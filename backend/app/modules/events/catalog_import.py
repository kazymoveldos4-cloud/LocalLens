"""Offline validated curated manifest -> manual owner SQL. Never connects to a database."""

from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AwareDatetime, Field, model_validator

from app.models.base import Input
from app.modules.events.ingestion import literal
from app.modules.events.links import ticket_url
from app.modules.events.schemas import Category, LiveEvent, Price


class Venue(Input):
    name: str = Field(min_length=1, max_length=200)
    country_code: str = Field(pattern=r"^[A-Z]{2}$")
    country: str = Field(min_length=1, max_length=100)
    city: str = Field(min_length=1, max_length=200)
    timezone: str
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    coordinate_source_url: str = Field(pattern=r"^https://[^\s]+$", max_length=2048)

    @model_validator(mode="after")
    def valid_timezone(self):
        try:
            ZoneInfo(self.timezone)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unverified venue timezone") from None
        return self


class DocumentedPrice(Price):
    note: str = Field(min_length=1, max_length=500)


class Entry(Input):
    slug: str = Field(pattern=r"^[a-z0-9-]{1,100}$")
    name: str = Field(min_length=1, max_length=200)
    venue_id: str
    start_date: date
    end_date: date
    start_time: time | None = None
    end_time: time | None = None
    category: Category
    event_url: str
    checked_at: AwareDatetime
    price: DocumentedPrice | None = None
    free_confirmed: bool = False
    status: str = "unknown"
    image_url: str | None = None
    photo_permission_url: str | None = None
    description: str = Field(min_length=1, max_length=4000)
    schedule_note: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def documented(self):
        if (
            self.end_date < self.start_date
            or self.end_date.year > 2100
            or self.start_date.year < 2026
        ):
            raise ValueError("Invalid catalog dates")
        if ticket_url(self.event_url) != self.event_url:
            raise ValueError("Unreviewed official URL")
        if self.image_url or self.photo_permission_url:
            raise ValueError("No event photo has a reviewed distribution permission yet")
        if self.status not in {
            "unknown",
            "cancelled",
            "postponed",
            "rescheduled",
            "onsale",
            "offsale",
        }:
            raise ValueError("Invalid status")
        return self


class Manifest(Input):
    version: int
    checked_on: date
    method: str
    venues: dict[str, Venue]
    events: list[Entry] = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def unique(self):
        if self.version != 1:
            raise ValueError("Unknown manifest version")
        ids = [e.slug for e in self.events]
        sessions = [(e.event_url, e.start_date, e.start_time) for e in self.events]
        if len(set(ids)) != len(ids) or len(set(sessions)) != len(sessions):
            raise ValueError("Duplicate event identity/session")
        if any(e.venue_id not in self.venues for e in self.events):
            raise ValueError("Unverified venue")
        return self


def load(path: Path, now=None):
    now = now or datetime.now(timezone.utc)
    manifest = Manifest.model_validate_json(path.read_text(encoding="utf-8"))
    events = []
    for row in manifest.events:
        if row.checked_at > now:
            raise ValueError("Verification timestamp is in the future")
        v = manifest.venues[row.venue_id]
        zone = ZoneInfo(v.timezone)
        start = datetime.combine(row.start_date, row.start_time or time.min, zone)
        expiry = (
            datetime.combine(row.end_date, row.end_time, zone)
            if row.end_time
            else datetime.combine(row.end_date + timedelta(days=1), time.min, zone)
        )
        if row.checked_at >= expiry:
            raise ValueError("Verification must precede visibility deadline")
        prices = [] if not row.price else [Price(**row.price.model_dump(exclude={"note"}))]
        events.append(
            LiveEvent(
                id=uuid5(NAMESPACE_URL, "locallens:catalog:" + row.slug),
                source="catalog",
                external_id=row.slug,
                name=row.name,
                description=row.description,
                category=row.category,
                country=v.country,
                country_code=v.country_code,
                city=v.city,
                venue=v.name,
                latitude=v.latitude,
                longitude=v.longitude,
                timezone=v.timezone,
                local_date=row.start_date,
                local_end_date=row.end_date,
                local_time=row.start_time.isoformat() if row.start_time else None,
                starts_at=start.astimezone(timezone.utc) if row.start_time else None,
                ends_at=expiry.astimezone(timezone.utc) if row.end_time else None,
                ticket_url=row.event_url,
                prices=prices,
                free_confirmed=row.free_confirmed,
                status=row.status,
                phase="upcoming",
                updated_at=row.checked_at,
                expires_at=expiry,
                evidence={
                    "event_url": row.event_url,
                    "coordinate_source_url": v.coordinate_source_url,
                    "checked_at": row.checked_at,
                    "coordinate_precision": "venue_complex",
                    "price_source_url": row.event_url if prices else None,
                    "price_note": row.price.note if row.price else None,
                    "schedule_note": row.schedule_note,
                },
            )
        )
    return events


def sql(events, *, retire_missing=False):
    ids = ",".join(literal(str(e.id)) + "::uuid" for e in events)
    rows = [
        "-- Curated public facts only. Review and run manually as owner; no API credentials.",
        "-- Requires new 202612070001_stage6_catalog.sql; do not repeat earlier migrations.",
        "begin;",
        "set local standard_conforming_strings=on;",
        "do $$ begin if exists(select 1 from public.events where id=any(array["
        + ids
        + "]) and (source is not null or (event_payload->>'source') is distinct from 'catalog')) "
        "then raise exception 'Catalog UUID conflicts with existing data'; end if; end $$;",
    ]
    for e in events:
        cols = (
            "id,name,country,city,description,starts_at,ends_at,source_url,verified_at,"
            "is_published,source,external_id,event_category,country_code,updated_at,"
            "expires_at,event_status,event_payload"
        )
        values = [
            literal(str(e.id)),
            literal(e.name),
            literal(e.country),
            literal(e.city),
            literal(e.description),
            literal(e.starts_at.isoformat() if e.starts_at else None),
            literal(e.ends_at.isoformat() if e.ends_at else None),
            literal(e.ticket_url),
            literal(e.updated_at.isoformat()),
            "false" if e.status == "cancelled" else "true",
            "null",
            literal(e.external_id),
            literal(e.category),
            literal(e.country_code),
            literal(e.updated_at.isoformat()),
            literal(e.expires_at.isoformat()),
            literal(e.status),
            literal(e.model_dump_json()) + "::jsonb",
        ]
        updates = ",".join(
            c + "=excluded." + c
            for c in cols.split(",")
            if c not in {"id", "source", "external_id"}
        )
        rows.append(
            "insert into public.events(" + cols + ") values(" + ",".join(values) + ") "
            "on conflict(id) do update set " + updates + " where public.events.source is null "
            "and public.events.event_payload->>'source'='catalog'"
            " and public.events.updated_at<=excluded.updated_at;"
        )
    if retire_missing:
        rows.append(
            "update public.events set is_published=false where source is null and "
            "event_payload->>'source'='catalog' and id<>all(array[" + ids + "]);"
        )
    rows += ["select public.hide_ended_catalog_events();", "commit;"]
    return "\n".join(rows) + "\n"
