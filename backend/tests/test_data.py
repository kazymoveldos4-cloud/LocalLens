from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core import auth, database
from app.core.config import Settings
from app.main import create_app
from app.models.saved import SavedCreate
from app.models.trips import TripCreate

ALICE = "00000000-0000-4000-8000-000000000001"
BOB = "00000000-0000-4000-8000-000000000002"
PLACE = "10000000-0000-4000-8000-000000000001"
EVENT = "20000000-0000-4000-8000-000000000001"
TRIP = "30000000-0000-4000-8000-000000000001"
NOW = "2026-11-16T00:00:00Z"
PLACE_ROW = dict(
    id=PLACE,
    name="Test public landmark",
    country="Test country",
    city=None,
    description="",
    latitude=35,
    longitude=135,
    source_url="https://example.test/official",
    coordinate_source_url="https://example.test/coordinates",
    verified_at=NOW,
)
EVENT_ROW = dict(
    id=EVENT,
    name="Test event",
    country="Test country",
    city=None,
    description="",
    source_url="https://example.test/organizer",
    verified_at=NOW,
    starts_at=None,
    ends_at=None,
)


def trip(owner):
    return dict(
        id=TRIP,
        user_id=owner,
        title="Сапар",
        created_at=NOW,
        days=[
            dict(
                id="40000000-0000-4000-8000-000000000001",
                user_id=owner,
                day_number=1,
                stops=[
                    dict(
                        id="50000000-0000-4000-8000-000000000001",
                        user_id=owner,
                        position=1,
                        place_id=PLACE,
                    )
                ],
            )
        ],
    )


@pytest.fixture
def api(monkeypatch):
    state = SimpleNamespace(
        calls=[],
        code=None,
        leak=False,
        hidden=False,
        duplicate=False,
        corrupt=False,
        child_leak=False,
    )

    def handle(request):
        state.calls.append(request)
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        owner = ALICE if token == "alice" else BOB
        if request.url.path == "/auth/v1/user":
            if token not in ("alice", "bob"):
                return httpx.Response(401, json={"message": "bad JWT", "code": "bad_jwt"})
            return httpx.Response(
                200,
                json=dict(
                    id=owner,
                    aud="authenticated",
                    role="authenticated",
                    app_metadata={},
                    user_metadata={"display_name": "Test account"},
                    email="alice@example.test" if owner == ALICE else "bob@example.test",
                    created_at=NOW,
                ),
            )
        if state.code:
            return httpx.Response(
                400,
                json={
                    "code": state.code,
                    "message": "SECRET SQL DETAIL",
                    "details": "token private",
                    "hint": "internal",
                },
            )
        path = request.url.path
        if request.method == "HEAD" and path in ("/rest/v1/trips", "/rest/v1/saved_places"):
            assert request.url.params["user_id"] == f"eq.{owner}"
            return httpx.Response(200, headers={"content-range": "0-0/1"})
        if path == "/rest/v1/profiles":
            assert request.url.params["id"] == f"eq.{owner}"
            return (
                httpx.Response(200, json=[dict(id=BOB, display_name="Foreign", locale="kk-KZ")])
                if state.leak and owner == ALICE
                else httpx.Response(200, json=[])
            )
        if path == "/rest/v1/rpc/update_trip":
            import json

            body = json.loads(request.content)
            assert body["p_id"] == TRIP and body["p_expected_version"] == 1
            if token == "bob":
                return httpx.Response(403, json={"code": "42501", "message": "Access denied"})
            row = trip(owner)
            row["title"] = body["p_trip"]["title"]
            row["version"] = 2
            return httpx.Response(200, json=row)
        if path == "/rest/v1/categories":
            return httpx.Response(200, json=[dict(id=PLACE, slug="culture", name="Мәдениет")])
        if path == "/rest/v1/places":
            assert request.url.params["is_published"] == "eq.true"
            return httpx.Response(200, json=[] if state.hidden else [PLACE_ROW])
        if path == "/rest/v1/events":
            assert request.url.params["is_published"] == "eq.true"
            return httpx.Response(200, json=[] if state.hidden else [EVENT_ROW])
        if path == "/rest/v1/trips":
            assert request.url.params["user_id"] == f"eq.{owner}"
            if request.method == "DELETE" and token == "bob":
                return httpx.Response(200, json=[])
            row = trip(BOB if state.leak and owner == ALICE else owner)
            if state.child_leak:
                row["days"][0]["stops"][0]["user_id"] = BOB
            return httpx.Response(200, json=[row])
        if path == "/rest/v1/rpc/create_trip":
            import json

            body = json.loads(request.content)
            assert list(body) == ["p_trip"] and "user_id" not in body["p_trip"]
            return httpx.Response(200, json=trip(owner))
        if path.startswith("/rest/v1/saved_"):
            kind = "place" if path.endswith("places") else "event"
            if request.method == "DELETE":
                assert request.url.params["user_id"] == f"eq.{owner}"
                assert request.url.params["place_id"] == f"eq.{PLACE}"
                return httpx.Response(200, json=[])
            if request.method == "POST":
                import json

                body = json.loads(request.content)
                assert body["user_id"] == owner
                if state.duplicate:
                    return httpx.Response(
                        409, json={"code": "23505", "message": "duplicate private"}
                    )
                return httpx.Response(201, json=[dict(id=TRIP, user_id=owner, created_at=NOW)])
            assert request.url.params["user_id"] == f"eq.{owner}"
            return httpx.Response(
                200,
                json=[
                    dict(
                        id=TRIP,
                        user_id=(BOB if state.leak else owner),
                        created_at=NOW,
                        **{
                            kind: None
                            if state.hidden
                            else (PLACE_ROW if kind == "place" else EVENT_ROW)
                        },
                    )
                ],
            )
        raise AssertionError(f"Unexpected mock request: {request.method} {path}")

    def transport():
        return httpx.Client(transport=httpx.MockTransport(handle))

    monkeypatch.setattr(auth, "create_auth_transport", transport)
    monkeypatch.setattr(database, "create_auth_transport", transport)
    settings = Settings(
        _env_file=None,
        supabase_url="https://project.supabase.co",
        supabase_publishable_key="sb_publishable_test_only",
    )
    with TestClient(create_app(settings)) as client:
        yield client, state


def headers(token="alice"):
    return {"Authorization": f"Bearer {token}"}


def test_public_catalog_and_uuid_details(api):
    client, state = api
    for name, item in [("places", PLACE), ("events", EVENT)]:
        response = client.get(f"/api/{name}?limit=5&offset=2&country=Test%20country")
        assert response.status_code == 200
        assert response.json()["source"] == "supabase"
        assert response.json()[name][0]["id"] == item
        assert client.get(f"/api/{name}/{item}").status_code == 200
        state.hidden = True
        assert client.get(f"/api/{name}/{item}").status_code == 404
        state.hidden = False
    assert any(r.url.params.get("offset") == "2" for r in state.calls)


@pytest.mark.parametrize(
    "path",
    [
        "/places?limit=101",
        "/places?offset=-1",
        "/places/not-a-uuid",
        "/events/not-a-uuid",
        "/events?starts_after=2026-11-16",
        "/events?starts_after=2026-11-17T00:00:00Z&starts_before=2026-11-16T00:00:00Z",
    ],
)
def test_public_validation(api, path):
    assert api[0].get("/api" + path).status_code == 422


@pytest.mark.parametrize("path", ["/trips", "/saved"])
def test_private_reads_require_verified_auth(api, path):
    client, _ = api
    assert client.get("/api" + path).status_code == 401
    assert client.get("/api" + path, headers=headers("expired")).status_code == 401
    for token in ("alice", "bob"):
        response = client.get("/api" + path + "?user_id=" + ALICE, headers=headers(token))
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert "user_id" not in response.text


@pytest.mark.parametrize("path", ["/trips", "/saved"])
def test_defense_in_depth_rejects_unexpected_owner(api, path):
    client, state = api
    state.leak = True
    assert client.get("/api" + path, headers=headers()).status_code == 403


def test_child_isolation(api):
    client, state = api
    state.child_leak = True
    assert client.get("/api/trips", headers=headers()).status_code == 403


def test_trip_created_by_atomic_rpc(api):
    client, state = api
    payload = {"title": " Сапар ", "days": [{"stops": [{"place_id": PLACE}]}]}
    response = client.post("/api/trips", json=payload, headers=headers())
    assert response.status_code == 201
    assert response.json()["days"][0]["stops"][0]["place_id"] == PLACE
    assert response.headers["cache-control"] == "no-store"
    assert [r.url.path for r in state.calls if r.method == "POST"] == ["/rest/v1/rpc/create_trip"]
    assert (
        client.post("/api/trips", json={**payload, "user_id": BOB}, headers=headers()).status_code
        == 422
    )


@pytest.mark.parametrize("kind,item", [("place", PLACE), ("event", EVENT)])
def test_save_checks_visibility_owner_and_duplicate(api, kind, item):
    client, state = api
    payload = {"type": kind, "item_id": item}
    assert client.post("/api/saved", json=payload).status_code == 401
    response = client.post("/api/saved", json=payload, headers=headers("bob"))
    assert response.status_code == 201 and response.json()["item_id"] == item
    state.duplicate = True
    assert client.post("/api/saved", json=payload, headers=headers()).status_code == 409
    state.hidden = True
    assert client.post("/api/saved", json=payload, headers=headers()).status_code == 404


@pytest.mark.parametrize(
    "code,status",
    [
        ("23503", 422),
        ("23514", 422),
        ("42501", 403),
        ("42P01", 503),
        ("PGRST202", 503),
        ("PGRST205", 503),
    ],
)
def test_provider_errors_are_sanitized(api, code, status):
    client, state = api
    state.code = code
    response = client.get("/api/places")
    assert response.status_code == status
    assert "SECRET" not in response.text and "token private" not in response.text


def test_unconfigured_is_not_demo_or_empty_success():
    with TestClient(create_app(Settings(_env_file=None))) as client:
        for path in ("places", "events"):
            assert client.get("/api/" + path).status_code == 503
        legacy = client.get("/api/catalog/places")
        assert legacy.status_code == 200 and legacy.json()["source"] == "curated_snapshot"
        assert len(legacy.json()["places"]) == 2


@pytest.mark.parametrize(
    "payload",
    [
        {"title": " ", "days": [{"stops": [{"place_id": PLACE}]}]},
        {"title": "x", "days": []},
        {"title": "x", "days": [{"stops": []}]},
        {"title": "x", "days": [{"stops": [{"place_id": "bad"}]}]},
        {"title": "x", "days": [{"stops": [{"place_id": PLACE}, {"place_id": PLACE}]}]},
        {"title": "x", "days": [{"stops": [{"place_id": PLACE, "user_id": BOB}]}]},
        {"title": "x", "days": [{"stops": [{"place_id": PLACE}]}] * 15},
    ],
)
def test_trip_input_bounds(payload):
    with pytest.raises(ValidationError):
        TripCreate.model_validate(payload)


def test_saved_input_rejects_owner_and_wrong_type():
    for payload in (
        {"type": "trip", "item_id": TRIP},
        {"type": "place", "item_id": PLACE, "user_id": BOB},
    ):
        with pytest.raises(ValidationError):
            SavedCreate.model_validate(payload)


def test_secret_key_not_used_or_exposed():
    settings = Settings(
        _env_file=None,
        supabase_url="https://project.supabase.co",
        supabase_publishable_key="sb_publishable_test",
        supabase_secret_key="sb_secret_test_never_use",
    )
    assert "sb_secret_test_never_use" not in repr(settings)
    assert "sb_publishable_test" not in repr(settings)
    from app.integrations.supabase_client import create_scoped_client

    seen = []

    def handle(request):
        seen.append((request.headers["apikey"], request.headers["authorization"]))
        return httpx.Response(200, json=[])

    with httpx.Client(transport=httpx.MockTransport(handle)) as transport:
        create_scoped_client(settings, "user-token", transport).table("trips").select(
            "id"
        ).execute()
    assert seen == [("sb_publishable_test", "Bearer user-token")]


@pytest.mark.parametrize("query", ["Киото", "  Оңтүстік   Корея  ", "Saint-Martin", "Éйфель"])
def test_safe_catalog_search(api, query):
    client, state = api
    response = client.get(
        "/api/places",
        params={"q": query, "hidden_gem": "true", "country": "Жапония", "category_id": PLACE},
    )
    assert response.status_code == 200
    request = [r for r in state.calls if r.url.path == "/rest/v1/places"][-1]
    normalized = " ".join(query.split())
    assert request.url.params["or"] == f"(name.ilike.%{normalized}%,country.ilike.%{normalized}%)"
    assert request.url.params["is_hidden_gem"] == "eq.true"
    assert request.url.params["category_id"] == f"eq.{PLACE}"
    assert request.url.params["country"] == "eq.Жапония"


@pytest.mark.parametrize(
    "q", ["x),is_published.eq.false", "*", "%", "_", "a\\b", 'a"b', "a;b", "x" * 101]
)
def test_filter_grammar_injection_rejected(api, q):
    client, state = api
    assert client.get("/api/places", params={"q": q}).status_code == 422
    assert not state.calls


def test_categories_endpoint(api):
    client, state = api
    response = client.get("/api/categories")
    assert response.status_code == 200
    assert response.json()[0]["slug"] == "culture"


@pytest.mark.parametrize("path", ["/api/profile", "/api/trips/" + TRIP])
def test_stage3_private_reads(api, path):
    client, _ = api
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers("expired")).status_code == 401
    response = client.get(path, headers=headers())
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    if path.endswith("profile"):
        assert response.json()["id"] == ALICE
        assert response.json()["saved_places_count"] == 1
        assert response.json()["trips_count"] == 1


def test_stage3_save_deletion_is_owner_scoped_and_idempotent(api):
    client, state = api
    assert client.delete("/api/saved/places/" + PLACE).status_code == 401
    for token in ("alice", "bob", "alice"):
        response = client.delete("/api/saved/places/" + PLACE, headers=headers(token))
        assert response.status_code == 204
    requests = [r for r in state.calls if r.method == "DELETE"]
    assert all(r.url.params["user_id"] in (f"eq.{ALICE}", f"eq.{BOB}") for r in requests)


def test_stage3_edit_requires_owner_and_version(api):
    client, _ = api
    body = {"title": "Updated", "days": [{"stops": [{"place_id": PLACE}]}], "expected_version": 1}
    assert client.put("/api/trips/" + TRIP, json=body).status_code == 401
    assert (
        client.put("/api/trips/" + TRIP, json=body, headers=headers("expired")).status_code == 401
    )
    assert client.put("/api/trips/" + TRIP, json=body, headers=headers("bob")).status_code == 403
    response = client.put("/api/trips/" + TRIP, json=body, headers=headers())
    assert response.status_code == 200 and response.json()["version"] == 2
    assert (
        client.put(
            "/api/trips/" + TRIP, json={**body, "user_id": BOB}, headers=headers()
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/trips/" + TRIP, json={**body, "expected_version": 0}, headers=headers()
        ).status_code
        == 422
    )
    body.pop("expected_version")
    assert client.put("/api/trips/" + TRIP, json=body, headers=headers()).status_code == 422


def test_stage3_trip_delete_does_not_delete_foreign_rows(api):
    client, _ = api
    assert client.delete("/api/trips/" + TRIP, headers=headers("bob")).status_code == 404
    assert client.delete("/api/trips/" + TRIP, headers=headers()).status_code == 204


@pytest.mark.parametrize(
    "dates",
    [
        {"start_date": "2027-01-03", "end_date": "2027-01-01"},
        {"start_date": "2027-01-03"},
        {"start_date": "not-date", "end_date": "2027-01-03"},
        {"start_date": "1900-01-01", "end_date": "1900-01-02"},
    ],
)
def test_stage3_trip_date_validation(dates):
    with pytest.raises(ValidationError):
        TripCreate.model_validate(
            {"title": "Trip", "days": [{"stops": [{"place_id": PLACE}]}], **dates}
        )


def test_profile_uses_verified_identity_and_rejects_foreign_profile(api):
    client, state = api
    response = client.get("/api/profile?user_id=" + BOB, headers=headers())
    assert response.status_code == 200
    assert response.json()["email"] == "alice@example.test"
    assert response.json()["display_name"] == "Test account"
    state.leak = True
    assert client.get("/api/profile", headers=headers()).status_code == 403
