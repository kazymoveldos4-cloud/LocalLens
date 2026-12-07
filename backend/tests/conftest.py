import pytest
from google import genai

from app.core.config import Settings


@pytest.fixture(autouse=True)
def no_real_gemini(monkeypatch):
    for name in Settings.model_fields:
        if name.startswith(
            ("gemini_", "groq_", "ai_", "wildlens_", "events_", "ticketmaster_", "seatgeek_")
        ):
            monkeypatch.delenv(name.upper(), raising=False)

    # Network generation is forbidden in all tests unless a test supplies a fake SDK.
    def forbidden(*args, **kwargs):
        pytest.fail("A test attempted to create a real Gemini SDK client")

    monkeypatch.setattr(genai, "Client", forbidden)
    import groq
    monkeypatch.setattr(groq, "Groq", forbidden)
    monkeypatch.setattr(groq, "AsyncGroq", forbidden)


@pytest.fixture(autouse=True)
def no_real_supabase(monkeypatch):
    import httpx

    for name in (
        "SUPABASE_URL",
        "SUPABASE_PUBLISHABLE_KEY",
        "SUPABASE_SECRET_KEY",
        "CORS_ORIGINS",
        "APP_ENV",
    ):
        monkeypatch.delenv(name, raising=False)

    def forbidden(*args, **kwargs):
        pytest.fail("A test attempted a real HTTP request; use MockTransport")

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", forbidden)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", forbidden)
