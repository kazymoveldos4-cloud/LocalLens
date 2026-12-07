"""SeatGeek v2 public metadata adapter. Pending approved Public Catalog contract smoke.

Deliberately ignores stats/listings/prices, performer photos and popularity estimates.
No API calls occur during construction, startup or tests without MockTransport.
"""

import asyncio
import json
import re
from datetime import datetime, timedelta, timezone
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from fastapi import HTTPException

from app.modules.events.links import ticket_url
from app.modules.events.providers.ticketmaster import clean, number
from app.modules.events.schemas import EventQuery, EventsResult, LiveEvent

ROOT = "https://api.seatgeek.com/2/"


def utc(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        # The documented datetime_utc field is UTC even without a suffix.
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except ValueError:
        return None


def normalize(raw, now=None, retention=86400):
    now = now or datetime.now(timezone.utc)
    if not isinstance(raw, dict) or isinstance(raw.get("id"), bool):
        raise ValueError("Invalid event")
    external = str(raw.get("id", ""))
    if not re.fullmatch(r"[1-9][0-9]{0,19}", external):
        raise ValueError("Invalid SeatGeek ID")
    name = clean(raw.get("title"), 200)
    if not name:
        raise ValueError("Missing event title")
    visible = utc(raw.get("visible_until"))
    if visible and visible <= now:
        raise ValueError("Expired source event")
    venue = raw.get("venue") if isinstance(raw.get("venue"), dict) else {}
    location = venue.get("location") if isinstance(venue.get("location"), dict) else {}
    lat, lon = number(location.get("lat"), 90), number(location.get("lon"), 180)
    if lat is None or lon is None:
        lat = lon = None
    tz = clean(venue.get("timezone"), 80)
    if tz:
        try:
            ZoneInfo(tz)
        except (ValueError, ZoneInfoNotFoundError):
            tz = None
    # Unknown/malformed flags fail closed: do not display a sentinel or estimate.
    date_known = raw.get("date_tbd") is False
    time_known = date_known and raw.get("time_tbd") is False
    local = None
    if date_known and isinstance(raw.get("datetime_local"), str):
        try:
            local = datetime.fromisoformat(raw["datetime_local"])
        except ValueError:
            pass
    starts = utc(raw.get("datetime_utc")) if time_known else None
    kind = raw.get("type")
    category = {
        "concert": "concerts",
        "music_festival": "festivals",
        "sports": "sports",
        "theater": "theatre",
        "theatre": "theatre",
        "comedy": "theatre",
    }.get(kind, "other")
    taxes = raw.get("taxonomies")
    if category == "other" and isinstance(taxes, list):
        if any(isinstance(t, dict) and t.get("name") == "sports" for t in taxes):
            category = "sports"
    status = "unknown"
    if raw.get("is_cancelled") is True:
        status = "cancelled"
    elif raw.get("is_postponed") is True:
        status = "postponed"
    code = venue.get("country")
    code = code if isinstance(code, str) and re.fullmatch(r"[A-Z]{2}", code) else None
    link = ticket_url(raw.get("url"))
    if link and not re.match(r"https://(?:www\.)?seatgeek\.com/", link):
        link = None
    return LiveEvent(
        id=uuid5(NAMESPACE_URL, "locallens:seatgeek:" + external),
        source="seatgeek",
        external_id=external,
        name=name,
        category=category,
        country_code=code,
        city=clean(venue.get("city"), 200),
        venue=clean(venue.get("name"), 200),
        address=clean(venue.get("address"), 500),
        starts_at=starts,
        local_date=local.date() if local else None,
        local_time=local.time().isoformat(timespec="seconds") if local and time_known else None,
        timezone=tz,
        latitude=lat,
        longitude=lon,
        ticket_url=link,
        prices=[],
        free_confirmed=False,
        status=status,
        phase=("upcoming" if starts > now else "started")
        if starts and status == "unknown"
        else "unknown",
        updated_at=now,
        expires_at=min(now + timedelta(seconds=retention), visible)
        if visible
        else now + timedelta(seconds=retention),
    )


class SeatGeekProvider:
    def __init__(self, settings, quota, transport=None, sleep=asyncio.sleep):
        self.settings, self.quota, self.transport, self.sleep = settings, quota, transport, sleep

    async def request(self, path, params):
        s = self.settings
        key = s.seatgeek_client_id.get_secret_value()
        if not s.events_live_enabled or not key:
            raise HTTPException(503, "Events provider is not enabled")
        try:
            async with asyncio.timeout(s.events_timeout_seconds):
                # Basic authentication is officially supported; no key in URL/logs.
                async with httpx.AsyncClient(
                    timeout=s.events_timeout_seconds,
                    follow_redirects=False,
                    transport=self.transport,
                    auth=httpx.BasicAuth(key, ""),
                ) as client:
                    for reservation in range(6):
                        try:
                            await asyncio.to_thread(self.quota.claim)
                            break
                        except HTTPException as exc:
                            if exc.detail != "Events request pace reached" or reservation == 5:
                                raise
                            await self.sleep(0.55)
                    # One outbound attempt; no automatic retry against an unapproved account quota.
                    async with client.stream("GET", ROOT + path, params=params) as response:
                        if response.status_code in (429, 503):
                            wait = self.quota.cooldown(response.headers.get("Retry-After"))
                            raise HTTPException(
                                response.status_code,
                                "Events provider unavailable",
                                headers={"Retry-After": str(wait or 60)},
                            )
                        if response.status_code == 404:
                            raise HTTPException(404, "Event not found")
                        if response.status_code != 200:
                            raise HTTPException(503, "Events provider unavailable")
                        data = bytearray()
                        async for part in response.aiter_bytes():
                            data.extend(part)
                            if len(data) > 2_000_000:
                                raise HTTPException(502, "Invalid provider response")
                        return json.loads(data)
        except (httpx.TimeoutException, TimeoutError):
            raise HTTPException(504, "Events provider timed out") from None
        except (httpx.HTTPError, ValueError, TypeError):
            raise HTTPException(502, "Invalid provider response") from None

    def normalize(self, raw):
        event = normalize(raw, retention=self.settings.events_retention_seconds)
        key = self.settings.seatgeek_client_id.get_secret_value()
        if key and key in event.model_dump_json():
            raise ValueError("Unsafe provider echo")
        return event

    async def search(self, q: EventQuery):
        # Public Catalog has no prices. Never infer prices/free admission from stats.
        if q.max_price is not None or q.currency or q.free_only:
            raise HTTPException(422, "Public Catalog does not provide ticket prices")
        params = {
            "per_page": q.size,
            "page": q.page + 1,
            "sort": "datetime_utc.asc" if q.sort == "date" else "score.desc",
        }
        if q.q:
            params["q"] = q.q
        if q.country:
            params["venue.country"] = q.country
        if q.city:
            params["venue.city"] = q.city
        params["datetime_local.gte"] = (q.start or datetime.now(timezone.utc).date()).isoformat()
        if q.end:
            params["datetime_local.lte"] = q.end.isoformat() + "T23:59:59"
        body = await self.request("events", params)
        try:
            if not isinstance(body, dict) or not isinstance(body.get("events"), list):
                raise ValueError("Invalid events")
            unique = {}
            for raw in body["events"]:
                try:
                    event = self.normalize(raw)
                    unique[event.id] = event
                except (ValueError, TypeError, AttributeError, KeyError):
                    continue
            meta = body["meta"]
            total = meta["total"]
            if isinstance(total, bool) or not isinstance(total, int) or total < 0:
                raise ValueError("Invalid total")
            return EventsResult(
                events=list(unique.values()),
                page=q.page,
                total_pages=min((total + q.size - 1) // q.size, (999 // q.size) + 1),
                provider_total=total,
                cached=False,
                filtered_on_page=bool(q.category),
                fetched_at=datetime.now(timezone.utc),
            )
        except (ValueError, TypeError, KeyError):
            raise HTTPException(502, "Invalid events response") from None

    async def detail(self, external_id):
        if not isinstance(external_id, str) or not re.fullmatch(r"[1-9][0-9]{0,19}", external_id):
            raise HTTPException(422, "Invalid event ID")
        try:
            return self.normalize(await self.request("events/" + external_id, {}))
        except (ValueError, TypeError, AttributeError, KeyError):
            raise HTTPException(502, "Invalid event response") from None
