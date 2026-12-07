import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.integrations.supabase import create_public_client
from app.main import create_app


@pytest.fixture
def client(monkeypatch):
    for key in ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "CORS_ORIGINS", "APP_ENV"):
        monkeypatch.delenv(key, raising=False)
    with TestClient(create_app(Settings(_env_file=None))) as test_client:
        yield test_client


def test_health_contract(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "locallens-api",
        "version": "0.1.0",
        "supabase_configured": False,
    }


@pytest.mark.parametrize(
    "origin", ["http://localhost:5173", "http://127.0.0.1:5173", "http://tauri.localhost"]
)
def test_allowed_cors(client, origin):
    response = client.options(
        "/api/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert "access-control-allow-credentials" not in response.headers


def test_disallowed_cors(client):
    response = client.options(
        "/api/health",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_mutations_not_exposed(client):
    assert client.post("/api/health").status_code == 405
    assert client.get("/api/saved").status_code == 401


@pytest.mark.parametrize("origin", ["*", "https://*.example.com", "https://site.test/path"])
def test_wildcards_and_paths_rejected(origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins=[origin])


def test_production_rejects_localhost():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_env="production")


def test_production_disables_docs():
    settings = Settings(_env_file=None, app_env="production", cors_origins=["https://app.test"])
    with TestClient(create_app(settings)) as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/api/health").status_code == 200


def test_supabase_optional():
    assert create_public_client(Settings(_env_file=None)) is None


def test_partial_supabase_rejected():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, supabase_url="https://project.supabase.co")


def test_privileged_key_rejected():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            supabase_url="https://project.supabase.co",
            supabase_publishable_key="sb_secret_example",
        )


def test_supabase_client_can_be_prepared_without_network():
    settings = Settings(
        _env_file=None,
        supabase_url="https://project.supabase.co",
        supabase_publishable_key="sb_publishable_example",
    )
    assert settings.supabase_configured
    assert create_public_client(settings) is not None


def test_desktop_disables_docs_and_keeps_health():
    with TestClient(create_app(Settings(_env_file=None, app_env="desktop"))) as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/api/health").status_code == 200
