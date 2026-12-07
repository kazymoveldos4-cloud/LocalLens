import asyncio
import copy
import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.modules.events.catalog_import import Manifest, load, sql
from app.modules.events.providers.catalog import CatalogProvider
from app.modules.events.providers.factory import configured, make_provider
from app.modules.events.schemas import EventQuery

ROOT = Path(__file__).parents[1]
NOW = datetime(2026, 12, 7, tzinfo=timezone.utc)


def records():
    return load(ROOT / "data/events.catalog.v1.json", NOW)


class Query:
    def __init__(self, events, count=None):
        self.events, self.count = events, count
        self.calls = []

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.calls.append((name, args, kwargs))
            return self

        return call

    def execute(self):
        return SimpleNamespace(
            data=[
                {"id": str(e.id), "event_payload": e.model_dump(mode="json")} for e in self.events
            ],
            count=self.count if self.count is not None else len(self.events),
        )


def provider(events=None, count=None):
    q = Query(events if events is not None else records(), count)
    return CatalogProvider(SimpleNamespace(table=lambda name: q)), q


def test_fifty_real_manifest_records_have_evidence_and_stable_ids():
    rows = records()
    assert len(rows) == 50 and len({e.id for e in rows}) == 50
    assert len({e.country_code for e in rows}) == 7
    assert [e.id for e in rows] == [e.id for e in records()]
    assert all(e.source == "catalog" and e.evidence and e.latitude is not None for e in rows)
    assert all(e.local_date > NOW.date() and e.expires_at > NOW for e in rows)
    assert sum(bool(e.prices) for e in rows) == 16
    assert sum(e.free_confirmed for e in rows) == 4
    assert all(e.image_url is None for e in rows)


def test_default_catalog_needs_no_vendor_key_or_live_switch():
    s = Settings(
        _env_file=None,
        supabase_url="https://fixture.supabase.co",
        supabase_publishable_key="sb_publishable_fixture",
    )
    assert s.events_provider == "catalog" and configured(s)
    assert isinstance(make_provider(s, Mock()), CatalogProvider)
    assert not configured(Settings(_env_file=None))


def test_catalog_full_filtering_and_exact_pagination():
    p, q = provider()
    first = asyncio.run(p.search(EventQuery()))
    assert len(first.events) == 12 and first.provider_total == 50 and first.total_pages == 5
    last = asyncio.run(p.search(EventQuery(page=4)))
    assert len(last.events) == 2 and not set(e.id for e in first.events) & set(
        e.id for e in last.events
    )
    result = asyncio.run(p.search(EventQuery(country="NO", category="theatre")))
    assert len(result.events) == 8 and result.provider_total == 8 and not result.filtered_on_page
    assert all(e.country_code == "NO" and e.catalogued for e in result.events)
    assert any(c[0] == "is_" and c[1] == ("source", "null") for c in q.calls)


def test_catalog_price_currency_free_unknown_and_search():
    p, _ = provider()
    free = asyncio.run(p.search(EventQuery(free_only=True)))
    assert len(free.events) == 4 and all(e.free_confirmed for e in free.events)
    london = asyncio.run(p.search(EventQuery(currency="GBP", max_price=20)))
    assert len(london.events) == 6 and all(e.prices for e in london.events)
    assert not asyncio.run(p.search(EventQuery(currency="GBP", max_price=19))).events
    exact = asyncio.run(
        p.search(EventQuery(q="rheingold", city="Осло", start="2027-02-01", end="2027-02-10"))
    )
    assert len(exact.events) == 3
    assert not asyncio.run(p.search(EventQuery(q="),source.eq.secret,*"))).events


def test_catalog_empty_errors_and_scope_are_honest():
    assert asyncio.run(provider([])[0].search(EventQuery())).provider_total == 0
    with pytest.raises(HTTPException) as e:
        asyncio.run(CatalogProvider().search(EventQuery()))
    assert e.value.status_code == 503
    with pytest.raises(HTTPException):
        asyncio.run(provider(count=5001)[0].search(EventQuery()))
    bad = records()[0].model_copy(update={"source": "ticketmaster"})
    with pytest.raises(HTTPException):
        asyncio.run(provider([bad])[0].search(EventQuery()))


def test_ended_or_cancelled_records_never_return_even_without_policy():
    active = records()[0]
    ended = active.model_copy(update={"expires_at": datetime(2000, 1, 1, tzinfo=timezone.utc)})
    cancelled = active.model_copy(update={"status": "cancelled"})
    # Invalid freshness fails closed; cancellation cannot be returned.
    with pytest.raises(HTTPException):
        asyncio.run(provider([ended])[0].search(EventQuery()))
    assert not asyncio.run(provider([cancelled])[0].search(EventQuery())).events


@pytest.mark.parametrize("change", ["duplicate", "date", "venue", "price", "photo", "timezone"])
def test_manifest_validation_rejects_unverified_data(change):
    raw = json.loads((ROOT / "data/events.catalog.v1.json").read_text(encoding="utf-8"))
    if change == "duplicate":
        raw["events"].append(copy.deepcopy(raw["events"][0]))
    if change == "date":
        raw["events"][0]["end_date"] = "2025-01-01"
    if change == "venue":
        raw["events"][0]["venue_id"] = "unknown"
    if change == "price":
        raw["events"][0]["price"]["minimum"] = "-1"
    if change == "timezone":
        raw["venues"]["sydney"]["timezone"] = "Unverified/Zone"
    if change == "photo":
        raw["events"][0]["image_url"] = "https://example.test/photo.jpg"
    with pytest.raises(ValueError):
        Manifest.model_validate(raw)


def test_manual_sql_preserves_ids_quotes_and_never_uses_user_admin_credentials():
    rows = records()
    text = sql(rows)
    assert "on conflict(id) do update" in text and "on conflict(source" not in text
    assert "source is null" in text and "Catalog UUID conflicts" in text
    assert "truncate" not in text.lower() and "delete from" not in text.lower()
    assert "service_role" not in text and "supabase_secret" not in text
    assert sql(rows) == text and "select public.hide_ended_catalog_events();" in text
    assert "id<>all" in sql(rows, retire_missing=True)


def test_catalog_request_uses_user_rls_and_never_external_provider(tmp_path, monkeypatch):
    from app.core.auth import require_session
    from app.main import create_app

    s = Settings(
        _env_file=None,
        supabase_url="https://fixture.supabase.co",
        supabase_publishable_key="sb_publishable_fixture",
    )
    app = create_app(s)
    p, q = provider()
    owner = "00000000-0000-4000-8000-000000000001"
    app.dependency_overrides[require_session] = lambda: SimpleNamespace(
        client=p.client, user_id=owner
    )
    monkeypatch.setattr("app.modules.events.router.TopEventsRepository.ready", lambda self: None)

    async def forbidden(*args):
        raise AssertionError("External provider invoked")

    app.state.events.search = forbidden
    with TestClient(app) as client:
        response = client.get("/api/top-events?country=NO")
        assert response.status_code == 200 and len(response.json()["events"]) == 8
        assert response.headers["Cache-Control"] == "no-store"
    app.dependency_overrides.clear()
    assert TestClient(app).get("/api/top-events").status_code == 401


def test_catalog_detail_rechecks_rls_instead_of_cached_publication(monkeypatch):
    from app.core.auth import require_session
    from app.main import create_app
    from app.modules.events.catalogue import TopEventsRepository

    s = Settings(_env_file=None)
    app = create_app(s)
    event = records()[0].model_copy(update={"catalogued": True})
    app.state.event_details = {str(event.id): event}
    app.dependency_overrides[require_session] = lambda: SimpleNamespace(
        client=object(), user_id="owner"
    )
    get = Mock(return_value=None)
    monkeypatch.setattr(TopEventsRepository, "get", get)
    with TestClient(app) as client:
        assert client.get("/api/top-events/" + str(event.id)).status_code == 404
    get.assert_called_once()
