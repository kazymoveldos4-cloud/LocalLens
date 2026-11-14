from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core import auth
from app.core.config import Settings
from app.integrations.supabase import create_scoped_client
from app.main import create_app

USER_ID = "d366c7f7-aa21-41d5-bd94-0a7772df2301"


def settings():
    return Settings(
        _env_file=None,
        supabase_url="https://project.supabase.co",
        supabase_publishable_key="sb_publishable_example",
    )


@pytest.fixture
def auth_client(monkeypatch):
    def handle(request):
        assert request.url.path == "/auth/v1/user"
        assert request.headers["apikey"] == "sb_publishable_example"
        token = request.headers["authorization"]
        if token == "Bearer expired":
            return httpx.Response(401, json={"message": "expired", "code": "bad_jwt"})
        if token == "Bearer offline":
            raise httpx.ConnectError("unavailable", request=request)
        if token == "Bearer limited":
            return httpx.Response(429, json={"message": "limited"})
        return httpx.Response(
            200,
            json={
                "id": USER_ID,
                "aud": "authenticated",
                "role": "authenticated",
                "app_metadata": {},
                "user_metadata": {},
                "created_at": "2026-01-01T00:00:00Z",
                "email": "private@example.test",
            },
        )

    monkeypatch.setattr(
        auth, "create_auth_transport", lambda: httpx.Client(transport=httpx.MockTransport(handle))
    )
    with TestClient(create_app(settings())) as client:
        yield client


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Basic invalid"}])
def test_missing_bearer_denied(auth_client, headers):
    response = auth_client.get("/api/auth/me", headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_remote_token_validation_and_minimal_response(auth_client):
    response = auth_client.get(
        "/api/auth/me?user_id=attacker",
        headers={
            "Authorization": "Bearer valid",
            "X-User-Id": "attacker",
        },
    )
    assert response.status_code == 200
    assert response.json() == {"id": USER_ID}
    assert response.headers["cache-control"] == "no-store"
    assert "private@example.test" not in response.text


def test_invalid_or_expired_token_denied(auth_client):
    assert (
        auth_client.get("/api/auth/me", headers={"Authorization": "Bearer expired"}).status_code
        == 401
    )


@pytest.mark.parametrize("token", ["offline", "limited"])
def test_auth_service_failure_is_not_an_auth_bypass(auth_client, token):
    assert (
        auth_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 503
    )


def test_unconfigured_auth_fails_closed(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    with TestClient(create_app(Settings(_env_file=None))) as client:
        assert (
            client.get("/api/auth/me", headers={"Authorization": "Bearer example"}).status_code
            == 503
        )


def test_rls_clients_do_not_share_tokens():
    seen = []

    def handle(request):
        seen.append(request.headers["authorization"])
        return httpx.Response(200, json=[])

    with httpx.Client(transport=httpx.MockTransport(handle)) as transport:
        first = create_scoped_client(settings(), "user-one", transport)
        second = create_scoped_client(settings(), "user-two", transport)
        # MockTransport only; no real tables or database requests.
        first.table("saved_places").select("id").execute()
        second.table("saved_places").select("id").execute()
        first.table("saved_places").select("id").execute()
    assert seen == ["Bearer user-one", "Bearer user-two", "Bearer user-one"]
    assert UUID(USER_ID)
