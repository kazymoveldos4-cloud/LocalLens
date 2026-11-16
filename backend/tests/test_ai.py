import asyncio
import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.genai import errors
from PIL import Image, PngImagePlugin

from app.core.ai_limits import AILimiter
from app.core.auth import AuthenticatedSession, require_session
from app.core.body_limit import MAX_IMAGE_BYTES
from app.core.config import Settings
from app.integrations import gemini_client
from app.main import create_app
from app.modules.explore.catalog import BY_ID, PLACES
from app.modules.route_planner.algorithm import distance_km, plan_route
from app.modules.wildlens.images import sanitize_image

NARRATIVE = {
    "text": "Начните с интересующего вас культурного объекта.",
    "place_ids": ["unesco-1103"],
    "insufficient_evidence": False,
}
VISUAL = {
    "matches": [{"place_id": "unesco-1103", "confidence": "low", "cues": ["architecture"]}],
    "privacy_sensitive": False,
    "insufficient_evidence": False,
}


def image_bytes():
    stream = BytesIO()
    info = PngImagePlugin.PngInfo()
    info.add_text("GPS", "private location; must be removed")
    Image.new("RGB", (20, 20), "green").save(stream, format="PNG", pnginfo=info)
    return stream.getvalue()


@pytest.fixture
def sdk(monkeypatch):
    generate = AsyncMock(return_value=SimpleNamespace(text=json.dumps(NARRATIVE)))

    class AsyncClient:
        models = SimpleNamespace(generate_content=generate)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

    factory = Mock(return_value=SimpleNamespace(aio=AsyncClient()))
    monkeypatch.setattr(gemini_client.genai, "Client", factory)
    return SimpleNamespace(generate=generate, factory=factory)


@pytest.fixture
def client(sdk):
    app = create_app(Settings(_env_file=None, gemini_api_key="test-key-not-real"))
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(
        UUID("d366c7f7-aa21-41d5-bd94-0a7772df2301"), None
    )
    with TestClient(app) as client:
        yield client


def question(**overrides):
    return {
        "question": "Как подготовиться к культурной поездке?",
        "external_processing_consent": True,
        **overrides,
    }


def test_guide_uses_official_sdk_and_canonical_sources(client, sdk):
    response = client.post("/api/ai-guide/ask", json=question())
    assert response.status_code == 200
    assert response.json()["places"][0]["source_url"] == BY_ID["unesco-1103"].source_url
    assert response.headers["cache-control"] == "no-store"
    assert sdk.generate.await_count == 1
    call = sdk.generate.call_args.kwargs
    assert call["model"] == "gemini-3.8-flash"
    assert call["config"].response_mime_type == "application/json"
    assert "Kazakh (kk-KZ)" in call["config"].system_instruction
    options = sdk.factory.call_args.kwargs["http_options"]
    assert options.timeout == 30000
    assert options.retry_options.attempts == 1


@pytest.mark.parametrize(
    "payload",
    [
        question(question=""),
        question(question="x" * 2001),
        question(external_processing_consent=False),
        {"question": "Travel?"},
        question(unknown="ignore validation"),
    ],
)
def test_invalid_input_and_missing_consent_never_call_gemini(client, sdk, payload):
    assert client.post("/api/ai-guide/ask", json=payload).status_code == 422
    sdk.generate.assert_not_awaited()


def test_auth_is_required_for_paid_endpoints(sdk):
    with TestClient(create_app(Settings(_env_file=None))) as client:
        assert client.post("/api/ai-guide/ask", json=question()).status_code == 401
        assert client.post("/api/wildlens/analyze", content=b"x").status_code == 401
        assert (
            client.post("/api/recommendations", json={"interests": ["culture"]}).status_code == 401
        )
    sdk.generate.assert_not_awaited()


@pytest.mark.parametrize(
    "output",
    [
        {**NARRATIVE, "place_ids": ["imaginary-place"]},
        {**NARRATIVE, "text": "See https://invented.example"},
        {**NARRATIVE, "text": "Coordinates 43.297, 68.271"},
        {**NARRATIVE, "sources": ["invented"]},
        {**NARRATIVE, "place_ids": ["unesco-1103", "unesco-1103"]},
    ],
)
def test_model_cannot_add_places_coordinates_or_sources(client, sdk, output):
    sdk.generate.return_value.text = json.dumps(output)
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 502


def test_insufficient_evidence_is_an_explicit_abstention(client, sdk):
    sdk.generate.return_value.text = json.dumps({**NARRATIVE, "insufficient_evidence": True})
    body = client.post("/api/ai-guide/ask", json=question()).json()
    assert body["insufficient_evidence"]
    assert body["places"] == []
    assert "недостаточно данных" in body["answer"]


@pytest.mark.parametrize(
    "failure,status",
    [
        (TimeoutError("sensitive detail"), 504),
        (RuntimeError("test-key-not-real private prompt"), 503),
        (errors.APIError(429, {"error": {"message": "private quota info"}}), 429),
        (errors.APIError(403, {"error": {"message": "test-key-not-real"}}), 503),
    ],
)
def test_provider_errors_are_sanitized_no_retries(client, sdk, failure, status):
    sdk.generate.side_effect = failure
    response = client.post("/api/ai-guide/ask", json=question())
    assert response.status_code == status
    assert "test-key-not-real" not in response.text
    assert "private" not in response.text
    assert sdk.generate.await_count == 1
    assert client.app.state.ai_limiter.active == 0


def test_overall_async_deadline(client, sdk):
    async def slow(**kwargs):
        await asyncio.sleep(10)

    client.app.state.settings.gemini_timeout_seconds = 1
    sdk.generate.side_effect = slow
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 504
    assert client.app.state.ai_limiter.active == 0


@pytest.mark.parametrize("output", [None, "", "not json", "{}"])
def test_empty_or_malformed_model_response(client, sdk, output):
    sdk.generate.return_value.text = output
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 502


def test_missing_backend_key_fails_without_sdk(client, sdk):
    client.app.state.settings.gemini_api_key = Settings(_env_file=None).gemini_api_key
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 503
    sdk.factory.assert_not_called()


def test_shared_quota_across_features(client, sdk):
    client.app.state.settings.ai_requests_per_minute = 1
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 200
    response = client.post(
        "/api/wildlens/analyze",
        content=image_bytes(),
        headers={"Content-Type": "image/png", "X-AI-Consent": "true"},
    )
    assert response.status_code == 429
    assert int(response.headers["retry-after"]) > 0
    assert sdk.generate.await_count == 1


def test_wildlens_removes_metadata_and_uses_inline_image(client, sdk):
    sdk.generate.return_value.text = json.dumps(VISUAL)
    response = client.post(
        "/api/wildlens/analyze",
        content=image_bytes(),
        headers={"Content-Type": "image/png", "X-AI-Consent": "true"},
    )
    assert response.status_code == 200
    assert response.json()["matches"][0]["place"]["id"] == "unesco-1103"
    contents = sdk.generate.call_args.kwargs["contents"]
    data = contents.parts[1].inline_data
    assert data.mime_type == "image/jpeg"
    assert b"private location" not in data.data
    with Image.open(BytesIO(data.data)) as clean:
        assert len(clean.getexif()) == 0
        assert clean.size == (20, 20)


@pytest.mark.parametrize(
    "flags", [{"privacy_sensitive": True}, {"insufficient_evidence": True}, {"matches": []}]
)
def test_private_or_uncertain_images_do_not_expose_matches(client, sdk, flags):
    sdk.generate.return_value.text = json.dumps({**VISUAL, **flags})
    response = client.post(
        "/api/wildlens/analyze",
        content=image_bytes(),
        headers={"Content-Type": "image/png", "X-AI-Consent": "true"},
    )
    assert not response.json()["identified"]
    assert response.json()["matches"] == []


@pytest.mark.parametrize(
    "data,mime,status,consent",
    [
        (b"not an image", "image/png", 422, "true"),
        (image_bytes(), "image/jpeg", 415, "true"),
        (image_bytes(), "application/pdf", 415, "true"),
        (image_bytes(), "image/png", 422, "false"),
        (b"x" * (MAX_IMAGE_BYTES + 1), "image/png", 413, "true"),
    ],
)
def test_bad_images_are_rejected_before_provider(client, sdk, data, mime, status, consent):
    response = client.post(
        "/api/wildlens/analyze",
        content=data,
        headers={"Content-Type": mime, "X-AI-Consent": consent},
    )
    assert response.status_code == status
    sdk.generate.assert_not_awaited()


def test_json_body_limit_precedes_parsing(client, sdk):
    assert client.post("/api/ai-guide/ask", content=b"x" * 65537).status_code == 413
    sdk.generate.assert_not_awaited()


def test_recommendations_fallback_is_python_and_does_not_change_scores(client, sdk):
    sdk.generate.side_effect = RuntimeError("provider unavailable")
    body = client.post(
        "/api/recommendations",
        json={"interests": ["architecture"], "external_processing_consent": True},
    ).json()
    assert body["items"][0]["place"]["id"] == "unesco-1103"
    assert body["items"][0]["score"] == 1
    assert body["personalization"] is None
    assert body["ai_warning"]["status"] == 503


def test_route_math_survives_provider_failure(client, sdk):
    sdk.generate.side_effect = TimeoutError()
    result = client.post(
        "/api/route-planner/plan",
        json={"place_ids": [p.id for p in PLACES], "external_processing_consent": True},
    ).json()
    assert result["total_distance_km"] == round(distance_km(*PLACES), 3)
    assert result["stops"][0]["id"] == PLACES[0].id
    assert not result["is_driving_route"]
    assert result["ai_warning"]["status"] == 504


def test_non_ai_algorithms_work_without_a_provider_call(client, sdk):
    assert (
        client.post(
            "/api/recommendations", json={"interests": ["outdoors"], "personalize": False}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/route-planner/plan", json={"place_ids": [p.id for p in PLACES], "explain": False}
        ).status_code
        == 200
    )
    sdk.generate.assert_not_awaited()


@pytest.mark.parametrize("ids", [["made-up", "unesco-1103"], ["unesco-1103"] * 2])
def test_route_cannot_add_unverified_places(client, sdk, ids):
    assert (
        client.post(
            "/api/route-planner/plan", json={"place_ids": ids, "explain": False}
        ).status_code
        == 422
    )
    sdk.generate.assert_not_awaited()


def test_quota_clock_global_budget_and_concurrency():
    now = [0.0]
    settings = Settings(
        _env_file=None,
        ai_requests_per_minute=1,
        ai_global_requests_per_day=2,
        ai_max_concurrent_requests=1,
    )
    limiter = AILimiter(settings, clock=lambda: now[0])
    with limiter.reserve("one"):
        with pytest.raises(HTTPException) as exc:
            with limiter.reserve("two"):
                pass
        assert exc.value.status_code == 429
    with pytest.raises(HTTPException):
        with limiter.reserve("one"):
            pass
    now[0] = 61
    with limiter.reserve("two"):
        pass
    with pytest.raises(HTTPException):
        with limiter.reserve("three"):
            pass
    now[0] = 86462
    with limiter.reserve("one"):
        pass
    assert limiter.active == 0


def test_haversine_and_fixed_start_nearest_neighbor():
    origin = PLACES[0].model_copy(update={"id": "test-origin", "latitude": 0.0, "longitude": 0.0})
    near = origin.model_copy(update={"id": "test-near", "longitude": 1.0})
    far = origin.model_copy(update={"id": "test-far", "longitude": 2.0})
    assert distance_km(origin, near) == pytest.approx(111.195, abs=0.01)
    assert distance_km(origin, origin) == 0
    assert distance_km(near, origin) == distance_km(origin, near)
    ordered, _ = plan_route([origin, far, near])
    assert [p.id for p in ordered] == ["test-origin", "test-near", "test-far"]


def test_image_pixel_limit_and_exif_removal(monkeypatch):
    from app.modules.wildlens import images

    monkeypatch.setattr(images, "MAX_PIXELS", 100)
    with pytest.raises(HTTPException) as exc:
        sanitize_image(image_bytes(), "image/png")
    assert exc.value.status_code == 413


def test_new_post_cors_headers_are_explicit(client):
    response = client.options(
        "/api/wildlens/analyze",
        headers={
            "Origin": "http://tauri.localhost",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization,Content-Type,X-AI-Consent",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://tauri.localhost"


def test_chunked_body_limit_does_not_trust_content_length(client, sdk):
    response = client.post("/api/ai-guide/ask", content=iter([b"x" * 40000, b"x" * 40000]))
    assert response.status_code == 413
    sdk.generate.assert_not_awaited()


def test_animated_image_rejected():
    output = BytesIO()
    Image.new("RGB", (20, 20), "red").save(
        output,
        format="WEBP",
        save_all=True,
        append_images=[Image.new("RGB", (20, 20), "blue")],
        duration=100,
        loop=0,
    )
    with pytest.raises(HTTPException) as exc:
        sanitize_image(output.getvalue(), "image/webp")
    assert exc.value.status_code == 415


def test_custom_model_is_used_without_silent_fallback(client, sdk):
    client.app.state.settings.gemini_model = "gemini-custom-flash"
    assert client.post("/api/ai-guide/ask", json=question()).status_code == 200
    assert sdk.generate.call_args.kwargs["model"] == "gemini-custom-flash"


def test_gemini_key_is_not_a_status_or_health_field(client):
    assert client.get("/api/ai/status").json()["configured"]
    assert "test-key-not-real" not in client.get("/api/ai/status").text
    assert "test-key-not-real" not in client.get("/api/health").text
