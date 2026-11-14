import pytest
from google import genai

from app.core.config import Settings


@pytest.fixture(autouse=True)
def no_real_gemini(monkeypatch):
    for name in Settings.model_fields:
        if name.startswith(("gemini_", "ai_")):
            monkeypatch.delenv(name.upper(), raising=False)

    # Network generation is forbidden in all tests unless a test supplies a fake SDK.
    def forbidden(*args, **kwargs):
        pytest.fail("A test attempted to create a real Gemini SDK client")

    monkeypatch.setattr(genai, "Client", forbidden)
