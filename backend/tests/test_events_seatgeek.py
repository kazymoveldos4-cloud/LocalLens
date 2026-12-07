import asyncio
import copy
from datetime import datetime, timezone
from unittest.mock import Mock

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from app.modules.events.providers.factory import configured, make_provider
from app.modules.events.providers.seatgeek import SeatGeekProvider, normalize
from app.modules.events.providers.ticketmaster import TicketmasterProvider
from app.modules.events.quota import EventsQuota
from app.modules.events.schemas import EventQuery, LiveEvent

NOW = datetime(2026, 12, 5, tzinfo=timezone.utc)
RAW = {
    "id": 12345,
    "title": "Synthetic fixture only",
    "type": "concert",
    "datetime_local": "2026-12-20T19:00:00",
    "datetime_utc": "2026-12-21T00:00:00",
    "time_tbd": False,
    "date_tbd": False,
    "url": "https://seatgeek.com/test/concert/12345",
    "stats": {"lowest_price": 0, "highest_price": 10},
    "venue": {
        "name": "Fixture venue",
        "city": "New York",
        "country": "US",
        "timezone": "America/New_York",
        "location": {"lat": 40.7, "lon": -74.0},
    },
}


def settings(**kw):
    return Settings(
        _env_file=None,
        events_provider="seatgeek",
        seatgeek_client_id="fixture_client_only",
        events_live_enabled=True,
        **kw,
    )


def test_normalize_ignores_prices_and_preserves_source_identity():
    e = normalize(RAW, NOW)
    assert e.source == "seatgeek" and e.external_id == "12345"
    assert e.id == normalize(RAW, NOW).id
    assert e.prices == [] and not e.free_confirmed and e.image_url is None
    assert e.local_time == "19:00:00" and e.starts_at.hour == 0
    assert e.timezone == "America/New_York" and e.phase == "upcoming"
    assert e.country_code == "US" and e.ends_at is None
    with pytest.raises(ValidationError):
        LiveEvent.model_validate({**e.model_dump(), "free_confirmed": True})


@pytest.mark.parametrize("flag", ["time_tbd", "date_tbd"])
def test_tbd_never_displays_sentinel(flag):
    raw = copy.deepcopy(RAW)
    raw[flag] = True
    e = normalize(raw, NOW)
    assert e.local_time is None and e.starts_at is None
    if flag == "date_tbd":
        assert e.local_date is None


@pytest.mark.parametrize("identifier", [True, None, "../1", "0", -1])
def test_bad_id_rejected(identifier):
    with pytest.raises(ValueError):
        normalize({**RAW, "id": identifier}, NOW)


def test_missing_flags_coords_and_timezone_are_unknown():
    e = normalize(
        {
            "id": 1,
            "title": "Fixture",
            "datetime_local": "2026-12-20T03:30:00",
            "datetime_utc": "2026-12-20T03:30:00",
            "venue": {"timezone": "Invalid"},
        },
        NOW,
    )
    assert e.local_date is None and e.local_time is None and e.starts_at is None
    assert e.latitude is None and e.longitude is None and e.timezone is None


def test_visible_until_bounds_and_expired_rejection():
    e = normalize({**RAW, "visible_until": "2026-12-05T01:00:00"}, NOW)
    assert e.expires_at.hour == 1
    with pytest.raises(ValueError):
        normalize({**RAW, "visible_until": "2026-12-04T01:00:00"}, NOW)


def test_factory_status_and_credentials_do_not_cross_providers():
    s = settings()
    q = Mock()
    assert isinstance(make_provider(s, q), SeatGeekProvider) and configured(s)
    tm = Settings(
        _env_file=None,
        events_provider="ticketmaster",
        events_live_enabled=True,
        seatgeek_client_id="fixture",
    )
    assert isinstance(make_provider(tm, q), TicketmasterProvider) and not configured(tm)
    with TestClient(create_app(s)) as client:
        assert client.get("/api/top-events/status").json()["provider"] == "seatgeek"
        assert client.get("/api/top-events").status_code == 401
    assert "fixture_client_only" not in repr(s)


def test_quota_scope_separates_provider_credentials(tmp_path):
    s = settings(events_quota_path=tmp_path / "quota.db")
    q = EventsQuota(s)
    tm = EventsQuota(s.model_copy(update={"events_provider": "ticketmaster"}))
    assert q.scope != tm.scope and "fixture_client_only" not in q.scope


def test_mock_search_fixed_host_basic_auth_paging_and_encoding():
    async def run():
        seen = []

        def handle(req):
            seen.append(req)
            assert req.url.host == "api.seatgeek.com" and req.url.path == "/2/events"
            assert req.url.params["page"] == "2" and req.url.params["venue.country"] == "US"
            assert req.url.params["q"] == "rock & pop"
            assert "client_id" not in req.url.params and req.headers["authorization"].startswith(
                "Basic "
            )
            return httpx.Response(200, json={"events": [RAW, RAW], "meta": {"total": 25}})

        quota = Mock()
        p = SeatGeekProvider(settings(), quota, httpx.MockTransport(handle))
        result = await p.search(EventQuery(q="rock & pop", country="US", page=1))
        assert len(result.events) == 1 and result.page == 1 and result.total_pages == 3
        assert len(seen) == 1 and quota.claim.call_count == 1

    asyncio.run(run())


@pytest.mark.parametrize(
    "query", [{"free_only": True}, {"currency": "USD"}, {"currency": "USD", "max_price": 10}]
)
def test_price_filters_rejected_without_request(query):
    p = SeatGeekProvider(settings(), Mock())
    with pytest.raises(HTTPException) as exc:
        asyncio.run(p.search(EventQuery(**query)))
    assert exc.value.status_code == 422
    p.quota.claim.assert_not_called()


@pytest.mark.parametrize(
    "status,expected", [(429, 429), (503, 503), (302, 503), (401, 503), (404, 404)]
)
def test_provider_errors_are_bounded_and_do_not_leak(status, expected):
    seen = []

    def handle(req):
        seen.append(req)
        return httpx.Response(status, text="fixture_client_only", headers={"Retry-After": "60"})

    q = Mock()
    q.cooldown.return_value = 60
    p = SeatGeekProvider(settings(), q, httpx.MockTransport(handle))
    with pytest.raises(HTTPException) as exc:
        asyncio.run(p.search(EventQuery()))
    assert exc.value.status_code == expected and "fixture_client_only" not in str(exc.value)
    assert len(seen) == 1


def test_echo_in_detail_rejected():
    p = SeatGeekProvider(
        settings(),
        Mock(),
        httpx.MockTransport(
            lambda req: httpx.Response(200, json={**RAW, "title": "fixture_client_only"})
        ),
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(p.detail("12345"))
    assert exc.value.status_code == 502


def test_disabled_provider_never_calls_transport():
    p = SeatGeekProvider(settings().model_copy(update={"events_live_enabled": False}), Mock())
    with pytest.raises(HTTPException) as exc:
        asyncio.run(p.search(EventQuery()))
    assert exc.value.status_code == 503
    p.quota.claim.assert_not_called()


def test_ticketmaster_quota_scope_survives_upgrade(tmp_path):
    import hashlib

    s = Settings(
        _env_file=None,
        events_provider="ticketmaster",
        ticketmaster_api_key="existing_fixture",
        events_quota_path=tmp_path / "q.db",
    )
    assert EventsQuota(s).scope == hashlib.sha256(b"existing_fixture").hexdigest()


def test_service_rejects_unsupported_filters_even_with_cached_provider():
    from app.modules.events.service import EventsService

    service = EventsService(settings(), Mock())
    with pytest.raises(HTTPException) as exc:
        asyncio.run(service.search("owner", EventQuery(free_only=True)))
    assert exc.value.status_code == 422
    service.provider.search.assert_not_called()


def test_timeout_and_cancellation_do_not_retry():
    async def run():
        calls = []

        async def handle(req):
            calls.append(req)
            raise httpx.ReadTimeout("fixture")

        p = SeatGeekProvider(settings(), Mock(), httpx.MockTransport(handle))
        with pytest.raises(HTTPException) as exc:
            await p.search(EventQuery())
        assert exc.value.status_code == 504 and len(calls) == 1
        started = asyncio.Event()

        async def waiting(req):
            started.set()
            await asyncio.Event().wait()

        p = SeatGeekProvider(settings(), Mock(), httpx.MockTransport(waiting))
        task = asyncio.create_task(p.search(EventQuery()))
        await started.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert p.quota.claim.call_count == 1

    asyncio.run(run())
