import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock

import groq
import httpx
import pytest
from fastapi import HTTPException
from groq import AsyncGroq as RealAsyncGroq

from app.core.ai_limits import AILimiter
from app.core.config import Settings
from app.integrations.ai_dispatch import MultiProvider, configured
from app.integrations.groq_client import GroqBudget, client
from app.integrations.groq_service import GroqService, provider_error
from app.modules.ai_guide.schemas import GuideAnswer, MessageInput

A = "10000000-0000-4000-8000-000000000001"
ANSWER = {
    "answer": "Fixture only",
    "place_ids": [],
    "general_advice": [],
    "clarification": None,
    "plan": None,
}


def settings(tmp_path, **kw):
    return Settings(
        _env_file=None,
        ai_provider="groq",
        groq_api_key="fixture_key_only",
        groq_free_plan_confirmed=True,
        groq_budget_path=tmp_path / "budget.db",
        **kw,
    )


def test_budget_persists_and_refuses_eleventh_request(tmp_path):
    s = settings(tmp_path)
    for _ in range(10):
        GroqBudget(s).claim()
    assert GroqBudget(s).used() == 10
    with pytest.raises(HTTPException) as e:
        GroqBudget(s).claim()
    assert e.value.status_code == 429 and GroqBudget(s).used() == 10


def test_quota_store_fails_closed(tmp_path):
    path = tmp_path / "directory"
    path.mkdir()
    with pytest.raises(HTTPException) as e:
        GroqBudget(settings(tmp_path).model_copy(update={"groq_budget_path": path})).claim()
    assert e.value.status_code == 503


def test_free_plan_and_model_configuration_are_explicit(tmp_path):
    s = settings(tmp_path)
    assert configured(s)
    assert not configured(s.model_copy(update={"groq_free_plan_confirmed": False}))
    assert not configured(s.model_copy(update={"groq_model": "invented/model"}))
    assert not configured(s, vision=True)
    assert configured(
        s.model_copy(update={"wildlens_provider": "groq", "groq_vision_model": "qwen/qwen3.8-27b"}),
        vision=True,
    )
    assert "fixture_key_only" not in repr(s)


def test_sdk_uses_mock_transport_and_no_retries(monkeypatch, tmp_path):
    monkeypatch.setattr(groq, "AsyncGroq", RealAsyncGroq)
    seen = []

    def handle(req):
        seen.append(req)
        assert req.url.host == "api.groq.com" and "fixture_key_only" not in str(req.url)
        return httpx.Response(
            429, json={"error": {"message": "fixture"}}, headers={"retry-after": "60"}
        )

    async def run():
        async with client(settings(tmp_path), transport=httpx.MockTransport(handle)) as sdk:
            with pytest.raises(groq.RateLimitError):
                await sdk.models.list()

    asyncio.run(run())
    assert len(seen) == 1 and GroqBudget(settings(tmp_path)).used() == 1


class Stream:
    def __init__(self, chunks):
        self.chunks = chunks
        self.closed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        self.closed = True

    def __aiter__(self):
        return self.generate()

    async def generate(self):
        for text, finish in self.chunks:
            yield SimpleNamespace(
                choices=[SimpleNamespace(delta=SimpleNamespace(content=text), finish_reason=finish)]
            )


def factory(response, seen):
    @asynccontextmanager
    async def fake(s):
        async def create(**kw):
            seen.append(kw)
            return response

        yield SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

    return fake


def test_stream_validated_and_closed(tmp_path):
    source = Stream([(json.dumps(ANSWER)[:20], None), (json.dumps(ANSWER)[20:], "stop")])
    seen = []
    service = GroqService(
        settings(tmp_path), AILimiter(settings(tmp_path)), client_factory=factory(source, seen)
    )

    async def run():
        return [e async for e in service.stream("owner", {}, set())]

    events = asyncio.run(run())
    assert events[-1]["result"].answer == "Fixture only" and source.closed
    assert seen[0]["stream"] is True and seen[0]["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize(
    "raw,finish",
    [
        ("{}", "stop"),
        (json.dumps(ANSWER), "length"),
        (json.dumps({**ANSWER, "place_ids": [A]}), "stop"),
    ],
)
def test_invalid_output_never_becomes_answer(tmp_path, raw, finish):
    source = Stream([(raw, finish)])
    service = GroqService(
        settings(tmp_path), AILimiter(settings(tmp_path)), client_factory=factory(source, [])
    )

    async def run():
        return [e async for e in service.stream("owner", {}, set())]

    with pytest.raises(HTTPException) as e:
        asyncio.run(run())
    assert e.value.status_code == 502 and source.closed


def test_strict_plan_schema_preserves_title_and_catalog_enums(tmp_path):
    plan = {
        "title": "Fixture plan",
        "destination": "Fixture city",
        "budget_note": "Unknown costs",
        "transport_note": "Unknown transport",
        "days": [{"activities": [{"period": "morning", "description": "Fixture", "place_id": A}]}],
    }
    result = {**ANSWER, "plan": plan, "place_ids": [A]}
    response = SimpleNamespace(
        choices=[
            SimpleNamespace(
                finish_reason="stop", message=SimpleNamespace(content=json.dumps(result))
            )
        ]
    )
    seen = []
    service = GroqService(
        settings(tmp_path), AILimiter(settings(tmp_path)), client_factory=factory(response, seen)
    )

    async def run():
        return [e async for e in service.stream("owner", {"requested_days": 1}, {A})]

    events = asyncio.run(run())
    schema = seen[0]["response_format"]["json_schema"]["schema"]
    assert seen[0]["stream"] is False and seen[0]["response_format"]["json_schema"]["strict"]
    assert "title" in schema["$defs"]["TravelPlan"]["properties"]
    assert "title" in schema["$defs"]["TravelPlan"]["required"]
    assert schema["properties"]["place_ids"]["items"]["enum"] == [A]
    assert events[-1]["result"].plan.days[0].activities[0].place_id


class Provider:
    def __init__(self, status=None, output=False):
        self.status = status
        self.output = output
        self.calls = 0

    async def stream(self, *args, **kw):
        self.calls += 1
        if self.output:
            kw["on_output"]()
        if self.status:
            raise HTTPException(self.status, "fixture")
        yield {"event": "answer", "result": GuideAnswer(**ANSWER)}

    async def analyze(self, *args, **kw):
        self.calls += 1
        if self.output:
            kw["on_output"]()
        if self.status:
            raise HTTPException(self.status, "fixture")
        return "fixture analysis"


@pytest.mark.parametrize(
    "status,output,expected",
    [
        (503, False, 1),
        (429, False, 1),
        (502, False, 0),
        (422, False, 0),
        (401, False, 0),
        (503, True, 0),
    ],
)
def test_fallback_only_for_transient_errors_before_any_output(tmp_path, status, output, expected):
    s = settings(tmp_path, gemini_api_key="fixture_gemini", ai_fallback_providers=["gemini"])
    a, b = Provider(status, output), Provider()
    limiter = AILimiter(s)
    service = MultiProvider(s, limiter, providers={"groq": a, "gemini": b}, sleep=AsyncMock())

    async def run():
        return [e async for e in service.stream("owner", {}, set())]

    if expected:
        assert asyncio.run(run())[-1]["event"] == "answer"
    else:
        with pytest.raises(HTTPException):
            asyncio.run(run())
    assert (
        a.calls == 1
        and b.calls == expected
        and len(limiter.global_calls) == 1
        and limiter.active == 0
    )


def test_long_retry_after_is_not_truncated(tmp_path):
    service = MultiProvider(settings(tmp_path), AILimiter(settings(tmp_path)), sleep=AsyncMock())
    with pytest.raises(HTTPException):
        asyncio.run(
            service.pause(
                HTTPException(429, "quota", headers={"Retry-After": "120"}), 0, False, True
            )
        )
    service.sleep.assert_not_called()


def test_vision_fallback_never_uses_text_only_configuration(tmp_path):
    s = settings(
        tmp_path,
        wildlens_provider="groq",
        groq_vision_model="qwen/qwen3.8-27b",
        gemini_api_key="fixture",
        wildlens_fallback_providers=["gemini"],
    )
    a, b = Provider(503), Provider()
    service = MultiProvider(
        s, AILimiter(s), vision=True, providers={"groq": a, "gemini": b}, sleep=AsyncMock()
    )
    with pytest.raises(HTTPException):
        asyncio.run(service.analyze("owner", b"sanitized fixture", ""))
    assert b.calls == 0
    s = s.model_copy(update={"wildlens_model": "gemini-3.8-flash"})
    service = MultiProvider(
        s, AILimiter(s), vision=True, providers={"groq": a, "gemini": b}, sleep=AsyncMock()
    )
    assert asyncio.run(service.analyze("owner", b"sanitized fixture", "")) == "fixture analysis"


def test_cancellation_releases_logical_quota(tmp_path):
    started = asyncio.Event()

    class Waiting:
        async def stream(self, *args, **kwargs):
            started.set()
            await asyncio.Event().wait()
            yield {}

    s = settings(tmp_path)
    limiter = AILimiter(s)

    async def run():
        service = MultiProvider(s, limiter, providers={"groq": Waiting()})

        async def consume():
            return [e async for e in service.stream("owner", {}, set())]

        task = asyncio.create_task(consume())
        await started.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(run())
    assert limiter.active == 0


def test_groq_keys_are_rejected_in_user_input():
    with pytest.raises(ValueError):
        MessageInput(message="gsk_" + "a" * 40, external_processing_consent=True)


def test_bad_request_is_not_provider_retryable():
    error = groq.BadRequestError(
        "fixture",
        response=httpx.Response(400, request=httpx.Request("POST", "https://api.groq.com")),
        body=None,
    )
    exc = provider_error(error)
    assert exc.status_code == 502 and not exc.provider_retryable


def test_groq_stream_commits_history_and_restores_after_app_recreation(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from history_fake import HistoryDB

    from app.core.auth import require_session
    from app.integrations.ai_dispatch import NoQuota
    from app.main import create_app

    owner = "00000000-0000-4000-8000-000000000001"
    other = "00000000-0000-4000-8000-000000000002"
    db = HistoryDB()
    s = settings(tmp_path)
    monkeypatch.setattr("app.api.guide.retrieve", lambda *a: ([], {"places": [], "categories": []}))

    def build():
        app = create_app(s)
        app.dependency_overrides[require_session] = lambda: db.session(owner)
        source = Stream([(json.dumps(ANSWER), "stop")])
        provider = GroqService(s, NoQuota(), client_factory=factory(source, []))
        app.state.guide_gemini = MultiProvider(
            s, app.state.ai_limiter, providers={"groq": provider}
        )
        return TestClient(app)

    first = build()
    response = first.post(
        "/api/ai-guide/stream",
        json={"message": "Synthetic travel question", "external_processing_consent": True},
    )
    events = [json.loads(line) for line in response.text.splitlines()]
    assert events[-1]["event"] == "complete"
    key = events[-1]["result"]["conversation_id"]
    second = build()
    assert (
        second.get("/api/ai-guide/conversations/" + key).json()["messages"][-1]["text"]
        == ANSWER["answer"]
    )
    second.app.dependency_overrides[require_session] = lambda: db.session(other)
    assert second.get("/api/ai-guide/conversations/" + key).status_code == 404


def test_legacy_endpoints_use_groq_without_constructing_gemini(tmp_path, monkeypatch):
    from app.integrations.gemini_client import Narrative
    from app.integrations.legacy_ai import LegacyAI

    response = SimpleNamespace(
        choices=[
            SimpleNamespace(
                finish_reason="stop",
                message=SimpleNamespace(
                    content=json.dumps(
                        {
                            "text": "Fixture travel advice",
                            "place_ids": [],
                            "insufficient_evidence": True,
                        }
                    )
                ),
            )
        ]
    )
    seen = []
    monkeypatch.setattr("app.integrations.legacy_ai.client", factory(response, seen))
    s = settings(tmp_path)
    result = asyncio.run(
        LegacyAI(s, AILimiter(s)).generate("owner", Narrative, "Fixture", {}, set())
    )
    assert result.insufficient_evidence and seen[0]["model"] == s.groq_model


def test_groq_vision_preserves_strict_safety_validation(tmp_path):
    raw = {
        "confidence": "high",
        "needs_more_info": False,
        "privacy_sensitive": True,
        "observations": ["Fixture"],
        "hypotheses": [],
        "clarification": "",
    }
    response = SimpleNamespace(
        choices=[
            SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content=json.dumps(raw)))
        ]
    )
    s = settings(tmp_path, groq_vision_model="qwen/qwen3.8-27b")
    seen = []
    service = GroqService(s, AILimiter(s), client_factory=factory(response, seen))
    result = asyncio.run(service.analyze("owner", b"sanitized fixture", "Fixture hint"))
    assert result.confidence == "unknown" and result.hypotheses == [] and result.observations == []
    image = seen[0]["messages"][1]["content"][1]["image_url"]["url"]
    assert image.startswith("data:image/jpeg;base64,")
    assert "Fixture hint" in seen[0]["messages"][1]["content"][0]["text"]


def test_groq_sdk_hard_cap_blocks_transport_not_just_retry(tmp_path, monkeypatch):
    monkeypatch.setattr(groq, "AsyncGroq", RealAsyncGroq)
    s = settings(tmp_path, groq_request_limit=1)
    seen = []

    def handle(req):
        seen.append(req)
        return httpx.Response(200, json={"object": "list", "data": []})

    async def run():
        async with client(s, transport=httpx.MockTransport(handle)) as sdk:
            await sdk.models.list()
            with pytest.raises(groq.APIConnectionError):
                await sdk.models.list()

    asyncio.run(run())
    assert len(seen) == 1 and GroqBudget(s).used() == 1
