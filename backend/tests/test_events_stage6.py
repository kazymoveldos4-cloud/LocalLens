import asyncio
import copy
import json
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.auth import AuthenticatedSession, require_session
from app.core.config import Settings
from app.main import create_app
from app.models.trips import TripCreate
from app.modules.events.catalogue import TopEventsRepository
from app.modules.events.links import TICKET_DOMAINS, image_url, ticket_url
from app.modules.events.providers.ticketmaster import TicketmasterProvider, normalize
from app.modules.events.quota import EventsQuota
from app.modules.events.schemas import EventQuery, EventsResult
from app.modules.events.service import EventsService
from app.modules.route_planner.repository import owned_trip, trip_payload

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
NOW = datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
RAW = {
    "id": "test-event-1",
    "name": "Test live event",
    "url": "https://www.ticketmaster.com/event/test-event-1",
    "info": "<b>Fixture only</b>",
    "images": [{"url": "https://s1.ticketm.net/dam/a/test.jpg", "width": 800}],
    "dates": {
        "start": {
            "dateTime": "2026-12-20T19:00:00Z",
            "localDate": "2026-12-20",
            "localTime": "20:00:00",
        },
        "end": {"dateTime": "2026-12-20T21:00:00Z"},
        "timezone": "Europe/Paris",
        "status": {"code": "onsale"},
    },
    "classifications": [{"segment": {"name": "Music"}, "genre": {"name": "Rock"}}],
    "priceRanges": [{"currency": "EUR", "min": 20, "max": 50}],
    "_embedded": {
        "venues": [
            {
                "name": "Test public venue",
                "city": {"name": "Paris"},
                "country": {"name": "France", "countryCode": "FR"},
                "location": {"latitude": "48.8", "longitude": "2.3"},
                "address": {"line1": "Public venue address"},
            }
        ]
    },
}


def body(rows=None):
    return {
        "_embedded": {"events": rows if rows is not None else [copy.deepcopy(RAW)]},
        "page": {"totalElements": 30, "totalPages": 3},
    }


def settings(tmp_path, **kwargs):
    return Settings(
        _env_file=None,
        events_live_enabled=True,
        events_provider="ticketmaster",
        ticketmaster_api_key="TEST_ONLY_PRIVATE_KEY",
        events_quota_path=tmp_path / "quota.sqlite3",
        **kwargs,
    )


class Quota:
    def __init__(self):
        self.n = 0
        self.retry = None

    def claim(self):
        self.n += 1

    def cooldown(self, value):
        self.retry = value


def test_normalize_identity_prices_dates_and_unknown_fields():
    e = normalize(RAW, NOW)
    assert e.id == normalize(RAW, NOW).id
    assert e.prices[0].currency == "EUR" and e.prices[0].minimum == Decimal(20)
    assert e.timezone == "Europe/Paris" and e.local_time == "20:00:00"
    assert e.phase == "upcoming" and e.description == "Fixture only"
    assert not e.free_confirmed
    minimal = normalize({"id": "test-minimal", "name": "Unknown data"}, NOW)
    assert minimal.starts_at is None and minimal.country is None and minimal.latitude is None
    assert minimal.ticket_url is None and not minimal.prices and not minimal.free_confirmed


@pytest.mark.parametrize("field", ["dateTBA", "dateTBD", "timeTBA", "noSpecificTime"])
def test_tba_does_not_invent_time(field):
    raw = copy.deepcopy(RAW)
    raw["dates"]["start"][field] = True
    e = normalize(raw, NOW)
    assert e.starts_at is None and e.local_time is None
    if field in {"dateTBA", "dateTBD"}:
        assert e.local_date is None


@pytest.mark.parametrize("status", ["cancelled", "postponed", "rescheduled", "offsale"])
def test_event_status_preserved(status):
    raw = copy.deepcopy(RAW)
    raw["dates"]["status"]["code"] = status
    assert normalize(raw, NOW).status == status


def test_completion_requires_evidence_of_end():
    raw = copy.deepcopy(RAW)
    now = datetime(2026, 12, 21, tzinfo=timezone.utc)
    assert normalize(raw, now).phase == "ended"
    raw["dates"].pop("end")
    assert normalize(raw, now).phase == "started"


def test_price_currencies_not_combined_or_assumed_free():
    raw = copy.deepcopy(RAW)
    raw["priceRanges"] = [
        {"currency": "EUR", "min": 0, "max": 0},
        {"currency": "USD", "min": 20, "max": 30},
    ]
    e = normalize(raw, NOW)
    assert [p.currency for p in e.prices] == ["EUR", "USD"] and not e.free_confirmed
    raw["priceRanges"] = [{"min": "NaN", "max": 10}]
    assert not normalize(raw, NOW).prices


@pytest.mark.parametrize(
    "url",
    [
        "http://www.ticketmaster.com/event/test",
        "https://evil.test/",
        "https://ticketmaster.com.evil.test/",
        "https://a@ticketmaster.com/event/x",
        "file:///C:/test",
        "https://www.ticketmaster.com:444/event/test",
        "https://www.ticketmaster.com/\\evil",
    ],
)
def test_ticket_links_fail_closed(url):
    assert ticket_url(url) is None


def test_url_and_image_allowlists():
    assert ticket_url(RAW["url"] + "?redirect=https://evil.test") == RAW["url"]
    assert image_url("https://evil.test/dam/test.jpg") is None
    assert image_url("https://s1.ticketm.net/dam/a/test.jpg")
    assert image_url("https://s1.ticketm.net/dam/a/test.jpg?redirect=evil") is None
    domains = json.loads(
        (
            __import__("pathlib").Path(__file__).parents[2]
            / "frontend/src/shared/data/ticketDomains.json"
        ).read_text()
    )
    assert list(TICKET_DOMAINS) == domains


def test_coordinates_must_be_real_pair():
    raw = copy.deepcopy(RAW)
    raw["_embedded"]["venues"][0]["location"] = {"latitude": "91", "longitude": 2}
    e = normalize(raw, NOW)
    assert e.latitude is None and e.longitude is None


@pytest.mark.parametrize(
    "params",
    [
        {"page": 84},
        {"max_price": 20},
        {"country": "US,DE"},
        {"start": "2026-12-10", "end": "2026-12-01"},
        {"size": 21},
    ],
)
def test_search_validation(params):
    with pytest.raises(ValidationError):
        EventQuery(**params)


def test_provider_fixed_url_encoded_filters_dedupe(tmp_path):
    requests = []
    quota = Quota()

    def handler(r):
        requests.append(r)
        return httpx.Response(200, json=body([RAW, RAW]))

    p = TicketmasterProvider(settings(tmp_path), quota, httpx.MockTransport(handler))
    result = asyncio.run(
        p.search(
            EventQuery(
                q="artist&apikey=evil",
                country="FR",
                city="Paris",
                start="2026-12-10",
                end="2026-12-30",
                page=1,
            )
        )
    )
    assert len(result.events) == 1 and quota.n == 1
    r = requests[0]
    assert r.url.host == "app.ticketmaster.com" and r.url.path == "/discovery/v2/events.json"
    assert r.url.params["keyword"] == "artist&apikey=evil" and r.url.params["page"] == "1"
    assert r.url.params["countryCode"] == "FR" and "localStartDateTime" in r.url.params


@pytest.mark.parametrize(
    "code,expected,attempts", [(429, 429, 1), (503, 503, 1), (401, 503, 1), (302, 503, 1)]
)
def test_provider_failures_bounded(tmp_path, code, expected, attempts):
    quota = Quota()
    p = TicketmasterProvider(
        settings(tmp_path),
        quota,
        httpx.MockTransport(
            lambda r: httpx.Response(
                code, headers={"Retry-After": "120", "Location": "https://evil.test/"}
            )
        ),
        sleep=AsyncMock(),
    )
    with pytest.raises(HTTPException) as e:
        asyncio.run(p.search(EventQuery()))
    assert e.value.status_code == expected and quota.n == attempts
    assert "PRIVATE" not in str(e.value.detail)


def test_provider_timeout(tmp_path):
    def fail(r):
        raise httpx.ReadTimeout("sensitive URL")

    with pytest.raises(HTTPException) as e:
        asyncio.run(
            TicketmasterProvider(settings(tmp_path), Quota(), httpx.MockTransport(fail)).search(
                EventQuery()
            )
        )
    assert e.value.status_code == 504 and "sensitive" not in str(e.value.detail)


def test_no_key_or_no_explicit_enable_sends_nothing(tmp_path):
    quota = Quota()
    p = TicketmasterProvider(Settings(_env_file=None), quota)
    with pytest.raises(HTTPException):
        asyncio.run(p.search(EventQuery()))
    assert quota.n == 0


def test_unsupported_country_empty_without_external_call(tmp_path):
    quota = Quota()
    p = TicketmasterProvider(settings(tmp_path), quota)
    result = asyncio.run(p.search(EventQuery(country="KZ")))
    assert result.events == [] and quota.n == 0


def test_durable_quota_restart_cooldown_and_key_partition(tmp_path):
    now = [NOW.timestamp()]
    s = settings(tmp_path, events_daily_budget=2)
    q = EventsQuota(s, clock=lambda: now[0])
    q.claim()
    now[0] += 0.6
    EventsQuota(s, clock=lambda: now[0]).claim()
    now[0] += 0.6
    with pytest.raises(HTTPException):
        EventsQuota(s, clock=lambda: now[0]).claim()
    assert b"TEST_ONLY_PRIVATE_KEY" not in s.events_quota_path.read_bytes()
    now[0] = datetime(2026, 12, 6, tzinfo=timezone.utc).timestamp()
    q.claim()
    q.cooldown("120")
    now[0] += 2
    with pytest.raises(HTTPException):
        q.claim()


def test_cooldown_survives_midnight(tmp_path):
    now = [datetime(2026, 12, 5, 23, 59, 59, tzinfo=timezone.utc).timestamp()]
    q = EventsQuota(settings(tmp_path), clock=lambda: now[0])
    q.claim()
    q.cooldown("120")
    now[0] += 2
    with pytest.raises(HTTPException):
        q.claim()


async def service_scenario(tmp_path):
    s = settings(tmp_path)
    provider = SimpleNamespace(
        search=AsyncMock(
            return_value=EventsResult(
                events=[normalize(RAW, NOW)],
                page=0,
                total_pages=1,
                provider_total=1,
                cached=False,
                filtered_on_page=False,
                fetched_at=NOW,
            )
        )
    )
    svc = EventsService(s, provider)
    first, second = await asyncio.gather(svc.search(A, EventQuery()), svc.search(B, EventQuery()))
    assert provider.search.await_count == 1 and first.events and second.cached
    result = await svc.search(A, EventQuery(currency="USD", max_price=100))
    assert result.events == []
    result = await svc.search(A, EventQuery(currency="EUR", max_price=60))
    assert result.events
    result = await svc.search(A, EventQuery(free_only=True))
    assert result.events == []
    assert provider.search.await_count == 1
    await svc.search(A, EventQuery(refresh=True))
    assert provider.search.await_count == 1
    for _ in range(30):
        try:
            await svc.search(A, EventQuery())
        except HTTPException as e:
            assert e.status_code == 429
            break
    else:
        raise AssertionError("rate limit absent")


def test_cache_singleflight_currency_filters_and_rate(tmp_path):
    asyncio.run(service_scenario(tmp_path))


def test_cache_timer_removes_content():
    from app.modules.events.cache import ExpiringCache

    async def run():
        cache = ExpiringCache(0.01, 1)
        cache["a"] = "content"
        cache["b"] = "latest"
        assert "a" not in cache
        await asyncio.sleep(0.02)
        assert not cache

    asyncio.run(run())


def test_cancel_provider_task_cleans_lock(tmp_path):
    async def run():
        entered = asyncio.Event()

        async def pending(q):
            entered.set()
            await asyncio.Future()

        svc = EventsService(settings(tmp_path), SimpleNamespace(search=pending))
        t = asyncio.create_task(svc.search(A, EventQuery()))
        await entered.wait()
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        assert not svc.locks and not svc.cache

    asyncio.run(run())


def test_trip_compatibility_and_event_validation():
    p = "10000000-0000-4000-8000-000000000001"
    old = TripCreate(title="Old", days=[{"stops": [{"place_id": p}]}])
    assert trip_payload(old) == {"title": "Old", "days": [{"stops": [{"place_id": p}]}]}
    e = normalize(RAW, NOW)
    new = TripCreate(title="New", days=[{"stops": [], "event_stops": [{"event_id": e.id}]}])
    assert trip_payload(new)["days"][0]["event_stops"][0]["event_id"] == str(e.id)
    with pytest.raises(ValidationError):
        TripCreate(title="x", days=[{"stops": [], "event_stops": [{"event_id": e.id}] * 2}])


def test_owner_check_includes_event_stops():
    row = {
        "id": A,
        "user_id": A,
        "title": "Trip",
        "created_at": NOW,
        "days": [
            {
                "id": A,
                "user_id": A,
                "day_number": 1,
                "stops": [],
                "event_stops": [{"id": B, "user_id": B, "position": 1, "event_id": A}],
            }
        ],
    }
    with pytest.raises(HTTPException) as e:
        owned_trip(row, UUID(A))
    assert e.value.status_code == 403


@pytest.mark.parametrize(
    "url,method",
    [
        ("/api/top-events", "get"),
        ("/api/top-events/saved", "get"),
        ("/api/top-events/" + A, "get"),
        ("/api/saved/events/" + A, "delete"),
    ],
)
def test_private_endpoints_require_jwt(url, method):
    with TestClient(create_app(Settings(_env_file=None))) as c:
        assert getattr(c, method)(url).status_code == 401


def test_missing_key_state_and_schema_gating(tmp_path, monkeypatch):
    app = create_app(Settings(_env_file=None))
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(UUID(A), None)
    with TestClient(app) as c:
        assert not c.get("/api/top-events/status").json()["configured"]
        assert c.get("/api/top-events").status_code == 503
    app = create_app(settings(tmp_path))
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(UUID(A), None)

    def missing(self):
        raise HTTPException(503, "schema missing")

    monkeypatch.setattr(TopEventsRepository, "ready", missing)
    app.state.events.search = AsyncMock()
    with TestClient(app) as c:
        assert c.get("/api/top-events").status_code == 503
    app.state.events.search.assert_not_awaited()


def test_api_search_and_detail_mocked(tmp_path, monkeypatch):
    e = normalize(RAW)
    app = create_app(settings(tmp_path))
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(UUID(A), None)
    monkeypatch.setattr(TopEventsRepository, "ready", lambda self: None)
    monkeypatch.setattr(
        TopEventsRepository,
        "registered",
        lambda self, rows: [r.model_copy(update={"catalogued": True}) for r in rows],
    )
    app.state.events.provider.search = AsyncMock(
        return_value=EventsResult(
            events=[e],
            page=0,
            total_pages=1,
            provider_total=1,
            cached=False,
            filtered_on_page=False,
            fetched_at=NOW,
        )
    )
    with TestClient(app) as c:
        r = c.get("/api/top-events?country=FR")
        assert r.status_code == 200, r.text
        assert r.json()["events"][0]["catalogued"]
        assert c.get("/api/top-events/" + str(e.id)).status_code == 200
        assert c.get("/api/top-events?country=XX,evil").status_code == 422


def test_service_total_timeout_covers_queue_wait(tmp_path):
    async def run():
        s = settings(tmp_path, events_timeout_seconds=1)
        provider = SimpleNamespace(search=AsyncMock())
        svc = EventsService(s, provider)
        await svc.gate.acquire()
        await svc.gate.acquire()
        with pytest.raises(HTTPException) as exc:
            await svc.search(A, EventQuery())
        assert exc.value.status_code == 504
        provider.search.assert_not_awaited()
        assert not svc.locks

    asyncio.run(run())


def test_provider_echo_never_reaches_client(tmp_path):
    raw = copy.deepcopy(RAW)
    raw["info"] = "TEST_ONLY_PRIVATE_KEY"
    p = TicketmasterProvider(
        settings(tmp_path),
        Quota(),
        httpx.MockTransport(lambda r: httpx.Response(200, json=body([raw]))),
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(p.search(EventQuery()))
    assert exc.value.status_code == 502
    assert "PRIVATE_KEY" not in str(exc.value.detail)


def test_postponed_old_date_is_not_claimed_completed():
    raw = copy.deepcopy(RAW)
    raw["dates"]["status"]["code"] = "postponed"
    e = normalize(raw, datetime(2026, 12, 21, tzinfo=timezone.utc))
    assert e.status == "postponed" and e.phase == "unknown"


def test_cultural_classification_not_all_theatre():
    raw = copy.deepcopy(RAW)
    raw["classifications"] = [{"segment": {"name": "Arts & Theatre"}, "genre": {"name": "Dance"}}]
    assert normalize(raw, NOW).category == "culture"


def test_import_sql_escapes_text_and_preserves_identity():
    from app.modules.events.ingestion import import_sql

    event = normalize(RAW, NOW)
    event.name = "Test'); drop table public.events; --"
    sql = import_sql([event])
    assert "Test''); drop table public.events; --" in sql
    assert "on conflict(source,external_id) do update" in sql
    updates = sql.split("do update set", 1)[1]
    assert "id=excluded.id" not in updates and "external_id=excluded.external_id" not in updates


def test_api_rejects_provider_url_query(tmp_path, monkeypatch):
    app = create_app(settings(tmp_path))
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(UUID(A), None)
    app.state.events.search = AsyncMock()
    with TestClient(app) as c:
        assert c.get("/api/top-events?url=https://evil.test/").status_code == 422
    app.state.events.search.assert_not_awaited()


def test_503_without_retry_after_is_retried_once(tmp_path):
    quota = Quota()
    provider = TicketmasterProvider(
        settings(tmp_path),
        quota,
        httpx.MockTransport(lambda r: httpx.Response(503)),
        sleep=AsyncMock(),
    )
    with pytest.raises(HTTPException):
        asyncio.run(provider.search(EventQuery()))
    assert quota.n == 2


def test_provider_remaining_budget_header_stops_future_requests(tmp_path):
    quota = Quota()
    provider = TicketmasterProvider(
        settings(tmp_path),
        quota,
        httpx.MockTransport(
            lambda r: httpx.Response(200, headers={"Rate-Limit-Available": "0"}, json=body())
        ),
    )
    asyncio.run(provider.search(EventQuery()))
    assert quota.retry == "86400"


def test_shorter_retry_after_never_shortens_existing_cooldown(tmp_path):
    now = [NOW.timestamp()]
    q = EventsQuota(settings(tmp_path), clock=lambda: now[0])
    q.claim()
    q.cooldown("3600")
    q.cooldown("60")
    now[0] += 120
    with pytest.raises(HTTPException):
        q.claim()


def test_null_optional_metadata_is_not_fabricated():
    raw = copy.deepcopy(RAW)
    raw["images"] = None
    raw["classifications"] = None
    raw["dates"]["start"]["localTime"] = ""
    raw["_embedded"]["venues"][0]["address"] = {"line1": None}
    raw["_embedded"]["venues"][0]["location"] = {"latitude": False, "longitude": False}
    e = normalize(raw, NOW)
    assert e.image_url is None and e.local_time is None and e.address is None
    assert e.latitude is None and e.longitude is None and e.category == "other"


def test_deep_page_limit_uses_actual_page_size():
    assert EventQuery(page=83, size=12).page == 83
    assert EventQuery(page=999, size=1).page == 999
    with pytest.raises(ValidationError):
        EventQuery(page=84, size=12)
