import asyncio
import base64
import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.genai import errors
from PIL import Image

from app.core.ai_limits import AILimiter
from app.core.auth import AuthenticatedSession, require_session
from app.core.config import Settings
from app.main import create_app
from app.modules.wildlens import service as wild_service
from app.modules.wildlens.image_processing import MAX_UPLOAD_BYTES, prepare_image
from app.modules.wildlens.repository import WildLensRepository
from app.modules.wildlens.schemas import Analysis
from app.modules.wildlens.service import WildLensService

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
P = "10000000-0000-4000-8000-000000000001"
RESULT = {
    "confidence": "medium",
    "needs_more_info": False,
    "privacy_sensitive": False,
    "observations": ["Тау көрінеді"],
    "clarification": "",
    "hypotheses": [
        {
            "name": "Public mountain",
            "country": "Test",
            "region": "Region",
            "reasoning": "Тау белгілері",
            "category": "nature",
            "keywords": ["mountain"],
            "confidence": "medium",
        }
    ],
}
PLACE = {
    "id": P,
    "name": "Public mountain",
    "country": "Test",
    "city": "Region",
    "description": "Mountain outdoor nature",
    "latitude": 1,
    "longitude": 2,
    "source_url": "https://example.test/source",
    "coordinate_source_url": "https://example.test/coords",
    "category_id": "20000000-0000-4000-8000-000000000001",
    "is_hidden_gem": True,
    "is_public_landmark": True,
    "culture_tags": ["nature"],
    "verified_at": "2026-11-30T00:00:00Z",
    "is_published": True,
}


def image(fmt="PNG", exif=False):
    buffer = BytesIO()
    im = Image.new("RGB", (30, 20), "green")
    if exif:
        meta = Image.Exif()
        meta[270] = "private metadata"
        im.save(buffer, format=fmt, exif=meta)
    else:
        im.save(buffer, format=fmt)
    return buffer.getvalue()


@pytest.mark.parametrize(
    "fmt,mime", [("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")]
)
def test_supported_images_are_reencoded_and_metadata_stripped(fmt, mime):
    clean = prepare_image(image(fmt, True), mime)
    with Image.open(BytesIO(clean)) as im:
        assert im.format == "JPEG" and not im.getexif() and not im.info.get("icc_profile")


@pytest.mark.parametrize(
    "data,mime,status",
    [
        (b"", "image/png", 422),
        (b"bad image", "image/png", 422),
        (image(), "image/jpeg", 415),
        (image(), "application/pdf", 415),
        (b"x" * (MAX_UPLOAD_BYTES + 1), "image/png", 413),
    ],
)
def test_invalid_images(data, mime, status):
    with pytest.raises(HTTPException) as exc:
        prepare_image(data, mime)
    assert exc.value.status_code == status


def test_large_resolution_rejected():
    buf = BytesIO()
    Image.new("1", (5000, 4000)).save(buf, "PNG")
    with pytest.raises(HTTPException) as exc:
        prepare_image(buf.getvalue(), "image/png")
    assert exc.value.status_code == 413


def test_bomb_warning_rejected(monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 400)
    with pytest.raises(HTTPException):
        prepare_image(image(), "image/png")


def test_animated_image_rejected():
    buf = BytesIO()
    Image.new("RGB", (20, 20), "red").save(
        buf,
        "PNG",
        save_all=True,
        append_images=[Image.new("RGB", (20, 20), "blue")],
        duration=10,
        loop=0,
    )
    with pytest.raises(HTTPException) as exc:
        prepare_image(buf.getvalue(), "image/png")
    assert exc.value.status_code == 415


def test_downscale():
    buf = BytesIO()
    Image.new("RGB", (2400, 2000)).save(buf, "JPEG")
    with Image.open(BytesIO(prepare_image(buf.getvalue(), "image/jpeg"))) as im:
        assert max(im.size) <= 1600


@pytest.fixture
def sdk(monkeypatch):
    state = SimpleNamespace(raw=json.dumps(RESULT), closed=0, delay=False)

    async def stream():
        if state.delay:
            await asyncio.sleep(3)
        for i in range(0, len(state.raw), 30):
            yield SimpleNamespace(text=state.raw[i : i + 30])

    state.generate = AsyncMock(side_effect=lambda **_: stream())

    class Client:
        models = SimpleNamespace(generate_content_stream=state.generate)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            state.closed += 1

    state.factory = Mock(return_value=SimpleNamespace(aio=Client()))
    monkeypatch.setattr(wild_service.genai, "Client", state.factory)
    return state


def service(**kwargs):
    s = Settings(
        _env_file=None, gemini_api_key="test-only", wildlens_model="gemini-3.8-flash", **kwargs
    )
    return WildLensService(s, AILimiter(s), sleep=AsyncMock())


def test_real_sdk_contract_uses_image_and_simple_schema(sdk):
    result = asyncio.run(service().analyze(A, b"sanitized", "Тау"))
    assert result.confidence == "medium"
    call = sdk.generate.call_args.kwargs
    assert call["contents"].parts[1].inline_data.mime_type == "image/jpeg"
    assert call["contents"].parts[1].inline_data.data == b"sanitized"
    assert "minLength" not in str(call["config"].response_schema)
    assert sdk.factory.call_args.kwargs["http_options"].retry_options.attempts == 1
    assert sdk.closed == 1


@pytest.mark.parametrize(
    "raw",
    [
        "bad",
        json.dumps({**RESULT, "latitude": 1}),
        json.dumps({**RESULT, "observations": ["1.12345, 2.12345"]}),
        json.dumps({**RESULT, "clarification": "https://invented.test"}),
        "x" * 16001,
        json.dumps({**RESULT, "hypotheses": [{**RESULT["hypotheses"][0], "confidence": 0.9}]}),
    ],
)
def test_invalid_ai_data_not_retried(sdk, raw):
    sdk.raw = raw
    with pytest.raises(HTTPException) as exc:
        asyncio.run(service().analyze(A, b"safe", ""))
    assert exc.value.status_code == 502 and sdk.generate.await_count == 1


@pytest.mark.parametrize(
    "code,status,count", [(429, 429, 1), (503, 503, 2), (504, 504, 2), (400, 503, 1)]
)
def test_errors_bounded(sdk, code, status, count):
    sdk.generate.side_effect = errors.APIError(code, {"message": "SECRET"})
    with pytest.raises(HTTPException) as exc:
        asyncio.run(service().analyze(A, b"safe", ""))
    assert exc.value.status_code == status and "SECRET" not in str(exc.value.detail)
    assert sdk.generate.await_count == count


def test_separate_image_fallback(sdk):
    async def good():
        yield SimpleNamespace(text=json.dumps(RESULT))

    sdk.generate.side_effect = [errors.APIError(503, {}), good()]
    s = service(
        wildlens_fallback_models=["gemini-3.6-flash"], gemini_fallback_models=["gemini-3.5-flash"]
    )
    asyncio.run(s.analyze(A, b"safe", ""))
    assert [c.kwargs["model"] for c in sdk.generate.call_args_list] == [
        "gemini-3.8-flash",
        "gemini-3.6-flash",
    ]


def test_no_retry_after_partial_image_analysis(sdk):
    async def partial():
        yield SimpleNamespace(text='{"confidence":')
        raise errors.APIError(503, {})

    sdk.generate.side_effect = lambda **_: partial()
    with pytest.raises(HTTPException):
        asyncio.run(service().analyze(A, b"safe", ""))
    assert sdk.generate.await_count == 1


def test_timeout(sdk):
    sdk.delay = True
    with pytest.raises(HTTPException) as exc:
        asyncio.run(service(gemini_timeout_seconds=1).analyze(A, b"safe", ""))
    assert exc.value.status_code == 504 and sdk.closed == 1


def test_cancel_releases_resources(sdk):
    sdk.delay = True
    s = service()

    async def run():
        task = asyncio.create_task(s.analyze(A, b"safe", ""))
        await asyncio.sleep(0.02)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(run())
    assert sdk.closed == 1 and s.limiter.active == 0


def test_no_default_multimodal_model(sdk):
    s = Settings(_env_file=None, gemini_api_key="test-only")
    with pytest.raises(HTTPException):
        asyncio.run(WildLensService(s, AILimiter(s)).analyze(A, b"safe", ""))
    sdk.factory.assert_not_called()


@pytest.mark.parametrize("change", [{"hypotheses": []}, {"privacy_sensitive": True}])
def test_unknown_and_sensitive_are_conservative(change):
    result = Analysis.model_validate({**RESULT, **change})
    assert result.confidence == "unknown" and result.needs_more_info
    if result.privacy_sensitive:
        assert not result.observations and not result.hypotheses


class DB:
    def __init__(self):
        self.rows = []
        self.owner = A
        self.fail = False

    def table(self, name):
        return Query(self, name)


class Query:
    def __init__(self, db, name):
        self.db = db
        self.name = name
        self.filters = []
        self.fields = "*"

    def select(self, fields):
        self.fields = fields
        return self

    def eq(self, k, v):
        self.filters.append((k, v, True))
        return self

    def neq(self, k, v):
        self.filters.append((k, v, False))
        return self

    def limit(self, *args):
        return self

    def order(self, *args, **kwargs):
        return self

    def range(self, *args):
        return self

    def insert(self, row):
        self.new = row
        return self

    def delete(self):
        self.remove = True
        return self

    def execute(self):
        if self.db.fail:
            raise ValueError("private database error")
        if self.name == "places":
            rows = [PLACE]
        elif self.name == "categories":
            rows = [{"id": PLACE["category_id"], "name": "Табиғат", "slug": "nature"}]
        else:
            if hasattr(self, "new"):
                self.db.rows.append(
                    {"id": str(uuid4()), "created_at": "2026-11-30T00:00:00Z", **self.new}
                )
            rows = self.db.rows
        rows = [r for r in rows if all((r.get(k) == v) == equals for k, v, equals in self.filters)]
        if hasattr(self, "remove"):
            self.db.rows = [r for r in self.db.rows if r not in rows]
        # SELECT projection, including real removal of is_published before strict Place parsing.
        if self.fields != "*":
            rows = [{k: r[k] for k in self.fields.split(",")} for r in rows]
        return SimpleNamespace(data=rows)


@pytest.fixture
def api(sdk):
    db = DB()
    s = Settings(_env_file=None, gemini_api_key="test-only", wildlens_model="gemini-3.8-flash")
    app = create_app(s)
    app.dependency_overrides[require_session] = lambda: AuthenticatedSession(UUID(db.owner), db)
    with TestClient(app) as c:
        c.db = db
        c.app_instance = app
        yield c


HEAD = {"Content-Type": "image/png", "X-AI-Consent": "true"}


def test_api_history_lifecycle_and_owner_isolation(api):
    r = api.post("/api/wildlens/searches", content=image(), headers=HEAD)
    assert r.status_code == 201, r.text
    doc = r.json()
    key = doc["id"]
    assert doc["place_ids"] == [P] and doc["places"][0]["latitude"] == 1
    assert "image" not in json.dumps(api.db.rows)
    assert api.get("/api/wildlens/searches").json()["searches"][0]["id"] == key
    assert api.get("/api/wildlens/searches/" + key).json() == doc
    api.db.owner = B
    assert api.get("/api/wildlens/searches").json() == {"searches": []}
    assert api.get("/api/wildlens/searches/" + key).status_code == 404
    assert api.delete("/api/wildlens/searches/" + key).status_code == 404
    assert len(api.db.rows) == 1
    api.db.owner = A
    assert api.delete("/api/wildlens/searches/" + key).status_code == 204
    assert api.get("/api/wildlens/searches/" + key).status_code == 404


def test_missing_schema_fails_before_sdk(api, sdk):
    api.db.fail = True
    assert api.post("/api/wildlens/searches", content=image(), headers=HEAD).status_code == 503
    sdk.factory.assert_not_called()


@pytest.mark.parametrize(
    "path,method",
    [
        ("/searches", "get"),
        ("/searches", "post"),
        ("/catalog-search", "post"),
        ("/searches/" + P, "get"),
        ("/searches/" + P, "delete"),
    ],
)
def test_auth_required(path, method):
    with TestClient(create_app(Settings(_env_file=None))) as c:
        assert getattr(c, method)("/api/wildlens" + path).status_code == 401


@pytest.mark.parametrize(
    "headers,body,status",
    [
        ({}, image(), 422),
        ({"Content-Type": "text/plain", "X-AI-Consent": "true"}, image(), 415),
        (HEAD, b"bad", 422),
        ({**HEAD, "X-WildLens-Hint": "not_base64"}, image(), 422),
        (HEAD, b"x" * (MAX_UPLOAD_BYTES + 1), 413),
    ],
)
def test_api_input_fails_before_ai(api, sdk, headers, body, status):
    assert api.post("/api/wildlens/searches", content=body, headers=headers).status_code == status
    sdk.factory.assert_not_called()


def test_hint_and_manual_search_do_not_persist(api, sdk):
    r = api.post(
        "/api/wildlens/searches",
        content=image(),
        headers={**HEAD, "X-WildLens-Hint": base64.b64encode("Қосымша".encode()).decode()},
    )
    assert r.status_code == 201
    assert "Қосымша" not in json.dumps(api.db.rows, ensure_ascii=False)
    count = sdk.generate.await_count
    r = api.post("/api/wildlens/catalog-search", json={"hint": "mountain"})
    assert r.json()["mode"] == "manual_catalog_search" and r.json()["places"][0]["id"] == P
    assert sdk.generate.await_count == count


def test_unverified_hypothesis_cannot_get_coordinates(api, sdk):
    sdk.raw = json.dumps(
        {**RESULT, "hypotheses": [{**RESULT["hypotheses"][0], "name": "Not in catalog"}]}
    )
    r = api.post("/api/wildlens/searches", content=image(), headers=HEAD)
    assert r.status_code == 201 and r.json()["places"] == [] and r.json()["place_ids"] == []


def test_country_mismatch_does_not_match():
    repo = WildLensRepository(AuthenticatedSession(UUID(A), DB()))
    rows = repo.catalog()
    result = Analysis.model_validate(RESULT)
    result.hypotheses[0].country = "Other"
    assert not repo.match(result, rows)


def test_disconnection_cancels_provider():
    from app.modules.wildlens.router import cancellable

    closed = []

    async def operation():
        try:
            await asyncio.sleep(10)
        finally:
            closed.append(True)

    request = SimpleNamespace(is_disconnected=AsyncMock(return_value=True))
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(cancellable(request, operation()))
    assert closed == [True]


def test_alternative_name_and_category_lookup():
    repo = WildLensRepository(AuthenticatedSession(UUID(A), DB()))
    result = Analysis.model_validate(RESULT)
    result.hypotheses[0].name = "Alternative mountain name"
    result.hypotheses[0].keywords = ["Public mountain"]
    assert repo.match(result, repo.catalog()) == [UUID(P)]
    assert repo.manual("Табиғат")[0].id == UUID(P)


def test_unknown_result_never_gets_catalog_marker():
    repo = WildLensRepository(AuthenticatedSession(UUID(A), DB()))
    result = Analysis.model_validate({**RESULT, "confidence": "unknown"})
    assert repo.match(result, repo.catalog()) == []


def test_rate_limit_shared_with_guide_and_no_sdk_call(sdk):
    s = service(ai_requests_per_minute=1)
    with s.limiter.reserve(A):
        pass  # Simulates another AI feature consuming the shared logical quota.
    with pytest.raises(HTTPException) as exc:
        asyncio.run(s.analyze(A, b"safe", ""))
    assert exc.value.status_code == 429
    sdk.factory.assert_not_called()
