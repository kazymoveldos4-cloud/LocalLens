"""Request-scoped Supabase public catalog; no external API, secret role or bundled fallback."""

import asyncio
from datetime import datetime, timezone
from math import ceil
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app.core.database import database_errors
from app.modules.events.schemas import EventQuery, EventsResult, LiveEvent


def current_phase(event, now=None):
    now = now or datetime.now(timezone.utc)
    if event.starts_at and event.starts_at <= now:
        return "ongoing" if event.ends_at and event.ends_at > now else "started"
    local_today = now.astimezone(ZoneInfo(event.timezone)).date() if event.timezone else now.date()
    if event.local_date and event.local_date < local_today:
        return "started"
    if event.local_date == local_today and not event.starts_at:
        return "unknown"
    return "upcoming"


class CatalogProvider:
    def __init__(self, client=None):
        self.client = client

    def records(self):
        if self.client is None:
            raise HTTPException(503, "Catalog connection unavailable")
        now = datetime.now(timezone.utc)
        with database_errors():
            result = (
                self.client.table("events")
                .select("id,event_payload", count="exact")
                .is_("source", "null")
                .eq("is_published", True)
                .eq("event_payload->>source", "catalog")
                .gt("expires_at", now.isoformat())
                .order("starts_at")
                .order("id")
                .range(0, 4999)
                .execute()
            )
            if result.count is not None and result.count > len(result.data):
                raise HTTPException(503, "Catalog exceeds supported search window")
            events = []
            for row in result.data:
                try:
                    event = LiveEvent.model_validate(
                        {**row["event_payload"], "id": row["id"], "catalogued": True}
                    )
                except (ValueError, TypeError, KeyError):
                    raise HTTPException(
                        503, "Invalid catalog record; administrator review required"
                    ) from None
                if event.source != "catalog":
                    raise HTTPException(503, "Invalid catalog provenance")
                if event.expires_at <= now or event.status == "cancelled":
                    continue
                events.append(event.model_copy(update={"phase": current_phase(event, now)}))
            return events

    async def search(self, q: EventQuery):
        events = await asyncio.to_thread(self.records)
        words = q.q.casefold().split()

        def matches(e):
            text = " ".join(
                [e.name, e.country or "", e.country_code or "", e.city or "", e.description or ""]
            ).casefold()
            return (
                all(w in text for w in words)
                and (not q.country or e.country_code == q.country)
                and (not q.city or q.city.casefold() in (e.city or "").casefold())
                and (not q.category or e.category == q.category)
                and (not q.start or (e.local_end_date or e.local_date or q.start) >= q.start)
                and (not q.end or (e.local_date is not None and e.local_date <= q.end))
                and (not q.free_only or e.free_confirmed)
                and (
                    not q.currency
                    or any(
                        p.currency == q.currency
                        and (
                            q.max_price is None
                            or (p.maximum is not None and p.maximum <= q.max_price)
                        )
                        for p in e.prices
                    )
                )
            )

        events = [e for e in events if matches(e)]
        events.sort(key=lambda e: (e.local_date.isoformat() if e.local_date else "9999", str(e.id)))
        if q.sort == "relevance" and words:
            events.sort(key=lambda e: -sum(w in e.name.casefold() for w in words))
        total = len(events)
        return EventsResult(
            events=events[q.page * q.size : (q.page + 1) * q.size],
            page=q.page,
            total_pages=ceil(total / q.size),
            provider_total=total,
            cached=False,
            filtered_on_page=False,
            fetched_at=datetime.now(timezone.utc),
        )

    async def detail(self, external_id):
        rows = await asyncio.to_thread(self.records)
        event = next((e for e in rows if e.external_id == external_id), None)
        if event is None:
            raise HTTPException(404, "Event unavailable")
        return event
