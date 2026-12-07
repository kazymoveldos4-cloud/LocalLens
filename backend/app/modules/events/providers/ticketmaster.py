import asyncio
import html
import logging
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from app.modules.events.links import image_url, ticket_url
from app.modules.events.schemas import EventQuery, EventsResult, LiveEvent, Price

ROOT = "https://app.ticketmaster.com/discovery/v2/"
SUPPORTED_COUNTRIES = set(
    (
        "US AD AI AR AU AT AZ BS BH BB BE BM BR BG CA CL CN CO CR HR CY CZ DK DO EC EE FO FI "
        "FR GE DE GH GI GB GR HK HU IS IN IE IL IT JM JP KR LV LB LT LU MY MT MX MC ME MA NL "
        "AN NZ ND NO PE PL PT RO RU LC SA SA RS SG SK SI ZA ES SE CH TW TH TT TR UA AE UY VE"
    ).split()
)


def clean(value, maximum):
    if not isinstance(value, str):
        return None
    text = html.unescape(re.sub(r"<[^>]*>", "", value)).strip()
    text = re.sub(r"[\x00-\x1f\x7f]", " ", text)
    return text[:maximum] or None


def stamp(value):
    if not isinstance(value, str):
        return None
    try:
        t = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return t if t.tzinfo is not None else None
    except ValueError:
        return None


def number(value, limit):
    if isinstance(value, bool):
        return None
    try:
        x = float(value)
        return x if abs(x) <= limit else None
    except (ValueError, TypeError):
        return None


def normalize(raw, now=None, retention=86400):
    now = now or datetime.now(timezone.utc)
    dates = raw.get("dates") or {}
    start = dates.get("start") or {}
    end = dates.get("end") or {}
    venues = (raw.get("_embedded") or {}).get("venues") or []
    v = venues[0] if venues and isinstance(venues[0], dict) else {}
    country = v.get("country") or {}
    city = v.get("city") or {}
    location = v.get("location") or {}
    latitude, longitude = (
        number(location.get("latitude"), 90),
        number(location.get("longitude"), 180),
    )
    if latitude is None or longitude is None:
        latitude = longitude = None
    tba = start.get("dateTBA") or start.get("dateTBD")
    unknown_time = tba or start.get("timeTBA") or start.get("noSpecificTime")
    local_date = None
    if not tba:
        try:
            local_date = date.fromisoformat(start.get("localDate", ""))
        except (ValueError, TypeError):
            pass
    local_time = None if unknown_time else clean(start.get("localTime"), 8)
    if local_time and not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?", local_time):
        local_time = None
    tz = clean(dates.get("timezone") or v.get("timezone"), 80)
    if tz:
        try:
            ZoneInfo(tz)
        except (ValueError, ZoneInfoNotFoundError):
            tz = None
    starts = None if unknown_time else stamp(start.get("dateTime"))
    ends = stamp(end.get("dateTime"))
    if starts and ends and ends < starts:
        ends = None
    phase = (
        "ended"
        if ends and ends < now
        else "upcoming"
        if starts and starts > now
        else "ongoing"
        if starts and ends and starts <= now <= ends
        else "started"
        if starts and starts <= now
        else "unknown"
    )
    status = (dates.get("status") or {}).get("code", "unknown")
    if status not in {"onsale", "offsale", "cancelled", "postponed", "rescheduled"}:
        status = "unknown"
    if status in {"cancelled", "postponed"}:
        phase = "unknown"
    genre_labels = " ".join(
        str(x.get(k, {}).get("name", ""))
        for x in (raw.get("classifications") or [])
        for k in ("genre", "subGenre")
    ).casefold()
    labels = " ".join(
        str(x.get(k, {}).get("name", ""))
        for x in (raw.get("classifications") or [])
        for k in ("segment", "genre", "subGenre")
    ).casefold()
    name = clean(raw.get("name"), 200)
    if not name:
        raise ValueError("Missing event name")
    if "sport" in labels:
        category = "sports"
    elif "festival" in labels + " " + name.casefold():
        category = "festivals"
    elif "exhibit" in labels or "expo" in labels:
        category = "exhibitions"
    elif "music" in labels:
        category = "concerts"
    elif "theatre" in genre_labels or "theater" in genre_labels:
        category = "theatre"
    elif "arts" in labels:
        category = "culture"
    else:
        category = "other"
    prices = []
    for item in (raw.get("priceRanges") or [])[:8]:
        try:
            currency = item.get("currency")
            if not isinstance(currency, str) or not re.fullmatch("[A-Z]{3}", currency):
                currency = None
            lo = Decimal(str(item["min"])) if item.get("min") is not None else None
            hi = Decimal(str(item["max"])) if item.get("max") is not None else None
            prices.append(Price(minimum=lo, maximum=hi, currency=currency))
        except (InvalidOperation, ValidationError, TypeError, ValueError):
            continue
    pictures = [p for p in (raw.get("images") or []) if image_url(p.get("url"))]
    pictures.sort(key=lambda p: abs((number(p.get("width"), 100000) or 0) - 800))
    external = raw.get("id", "")
    return LiveEvent(
        id=uuid5(NAMESPACE_URL, "locallens:ticketmaster:" + external),
        external_id=external,
        name=name,
        description=clean(raw.get("info") or raw.get("pleaseNote"), 4000),
        category=category,
        country=clean(country.get("name"), 100),
        country_code=country.get("countryCode")
        if re.fullmatch(r"[A-Z]{2}", str(country.get("countryCode")))
        else None,
        city=clean(city.get("name"), 200),
        venue=clean(v.get("name"), 200),
        address=clean(
            " ".join(x for x in (v.get("address") or {}).values() if isinstance(x, str)), 500
        ),
        starts_at=starts,
        ends_at=ends,
        local_date=local_date,
        local_time=local_time,
        timezone=tz,
        latitude=latitude,
        longitude=longitude,
        image_url=pictures[0]["url"] if pictures else None,
        ticket_url=ticket_url(raw.get("url")),
        prices=prices,
        free_confirmed=False,
        status=status,
        phase=phase,
        updated_at=now,
        expires_at=now + timedelta(seconds=retention),
    )


class RedactAPIKey(logging.Filter):
    def filter(self, record):
        # httpx INFO logging includes the request URL, whose query contains apikey.
        if "ticketmaster" in record.getMessage().lower():
            record.msg = re.sub(r"(?i)(apikey=)[^&\s\"]+", r"\1[REDACTED]", record.getMessage())
            record.args = ()
        return True


class TicketmasterProvider:
    def __init__(self, settings, quota, transport=None, sleep=asyncio.sleep):
        self.settings, self.quota, self.transport, self.sleep = settings, quota, transport, sleep
        if not any(isinstance(f, RedactAPIKey) for f in logging.getLogger("httpx").filters):
            logging.getLogger("httpx").addFilter(RedactAPIKey())

    async def request(self, path, params):
        s = self.settings
        if not s.events_live_enabled or not s.ticketmaster_api_key.get_secret_value():
            raise HTTPException(503, "Events provider is not enabled")
        params = {**params, "apikey": s.ticketmaster_api_key.get_secret_value()}
        try:
            async with asyncio.timeout(s.events_timeout_seconds):
                async with httpx.AsyncClient(
                    timeout=s.events_timeout_seconds,
                    follow_redirects=False,
                    transport=self.transport,
                ) as client:
                    for attempt in range(2):
                        for reservation in range(6):
                            try:
                                await asyncio.to_thread(self.quota.claim)
                                break
                            except HTTPException as exc:
                                if exc.detail != "Events request pace reached" or reservation == 5:
                                    raise
                                await self.sleep(0.55)
                        async with client.stream("GET", ROOT + path, params=params) as response:
                            if response.headers.get("Rate-Limit-Available") == "0":
                                self.quota.cooldown("86400")
                            if response.status_code == 429:
                                wait = self.quota.cooldown(response.headers.get("Retry-After"))
                                raise HTTPException(
                                    429,
                                    "Events provider quota reached",
                                    headers={"Retry-After": str(wait or 60)},
                                )
                            if response.status_code == 503 and response.headers.get("Retry-After"):
                                wait = self.quota.cooldown(response.headers["Retry-After"])
                                raise HTTPException(
                                    503,
                                    "Events provider unavailable",
                                    headers={"Retry-After": str(wait or 60)},
                                )
                            if response.status_code == 503 and attempt == 0:
                                await self.sleep(0.6)
                                continue
                            if response.status_code == 404:
                                raise HTTPException(404, "Event not found")
                            if response.status_code != 200:
                                raise HTTPException(503, "Events provider unavailable")
                            data = bytearray()
                            async for part in response.aiter_bytes():
                                data.extend(part)
                                if len(data) > 2_000_000:
                                    raise HTTPException(502, "Invalid provider response")
                            import json

                            return json.loads(data)
        except (httpx.TimeoutException, TimeoutError):
            raise HTTPException(504, "Events provider timed out") from None
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            raise HTTPException(502, "Events provider returned invalid data") from None

    async def search(self, q: EventQuery):
        if q.country and q.country not in SUPPORTED_COUNTRIES:
            return EventsResult(
                events=[],
                page=q.page,
                total_pages=0,
                provider_total=0,
                cached=False,
                filtered_on_page=False,
                fetched_at=datetime.now(timezone.utc),
            )
        params = {
            "size": q.size,
            "page": q.page,
            "sort": "date,asc" if q.sort == "date" else "relevance,desc",
            "source": "ticketmaster",
            "includeTest": "no",
            "locale": "*",
        }
        if q.q:
            params["keyword"] = q.q
        if q.country:
            params["countryCode"] = q.country
        if q.city:
            params["city"] = q.city
        if q.start or q.end:
            begin = q.start or datetime.now(timezone.utc).date()
            finish = q.end or date(2100, 12, 31)
            params["localStartDateTime"] = f"{begin}T00:00:00,{finish}T23:59:59"
        else:
            params["startDateTime"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        mapping = {
            "concerts": "Music",
            "festivals": "Music",
            "sports": "Sports",
            "exhibitions": "Miscellaneous",
            "theatre": "Arts & Theatre",
            "culture": "Arts & Theatre",
        }
        if q.category in mapping:
            params["classificationName"] = mapping[q.category]
        body = await self.request("events.json", params)
        try:
            rows = (body.get("_embedded") or {}).get("events") or []
            if not isinstance(rows, list):
                raise ValueError("Invalid events array")
            unique = {}
            for raw in rows:
                try:
                    e = normalize(raw, retention=self.settings.events_retention_seconds)
                    if self.settings.ticketmaster_api_key.get_secret_value() in e.model_dump_json():
                        raise ValueError("Unsafe provider echo")
                    unique[e.id] = e
                except (ValueError, ValidationError, TypeError, KeyError, AttributeError):
                    continue
            if rows and not unique:
                raise ValueError("No valid provider records")
            meta = body.get("page") or {}
            total = int(meta.get("totalElements", 0))
            pages = min(int(meta.get("totalPages", 0)), (999 // q.size) + 1)
            return EventsResult(
                events=list(unique.values()),
                page=q.page,
                total_pages=max(0, pages),
                provider_total=max(0, total),
                cached=False,
                filtered_on_page=False,
                fetched_at=datetime.now(timezone.utc),
            )
        except (TypeError, ValueError, AttributeError):
            raise HTTPException(502, "Invalid events response") from None

    async def detail(self, external_id):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", external_id):
            raise HTTPException(422, "Invalid event ID")
        try:
            result = normalize(
                await self.request("events/" + external_id + ".json", {}),
                retention=self.settings.events_retention_seconds,
            )
            if self.settings.ticketmaster_api_key.get_secret_value() in result.model_dump_json():
                raise ValueError("Unsafe provider echo")
            return result
        except (ValueError, ValidationError, TypeError, KeyError, AttributeError):
            raise HTTPException(502, "Invalid event response") from None
