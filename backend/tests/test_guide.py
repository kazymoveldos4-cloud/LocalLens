import asyncio
import json
from contextlib import aclosing
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.genai import errors
from history_fake import HistoryDB
from pydantic import ValidationError

from app.core.ai_limits import AILimiter
from app.core.auth import require_session
from app.core.config import Settings
from app.main import create_app
from app.models.catalog import Category, Place
from app.modules.ai_guide import gemini_service, retrieval
from app.modules.ai_guide.context import build_context
from app.modules.ai_guide.conversations import Conversations
from app.modules.ai_guide.gemini_service import GuideGemini, partial_answer
from app.modules.ai_guide.schemas import GuideAnswer, MessageInput, provider_schema

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
P = "10000000-0000-4000-8000-000000000001"
C = "20000000-0000-4000-8000-000000000001"
ANSWER = {
    "answer": "Саяхат туралы **кеңес**.",
    "place_ids": [P],
    "general_advice": ["Жалпы кеңесті сапар алдында тексеріңіз."],
    "clarification": None,
    "plan": None,
}
PLACE = Place(
    id=P,
    name="Public landmark",
    country="Жапония",
    city="Киото",
    description="Мәдени нысан",
    latitude=35,
    longitude=135,
    source_url="https://example.test/source",
    coordinate_source_url="https://example.test/coordinates",
    category_id=C,
    is_public_landmark=True,
    verified_at="2026-11-24T00:00:00Z",
)


def data(**kwargs):
    return MessageInput(message="Жапония туралы кеңес", external_processing_consent=True, **kwargs)


@pytest.fixture
def sdk(monkeypatch):
    state = SimpleNamespace(raw=json.dumps(ANSWER, ensure_ascii=False), delay=False, closed=0)

    async def chunks():
        if state.delay:
            await asyncio.sleep(5)
        for pos in range(0, len(state.raw), 7):
            yield SimpleNamespace(text=state.raw[pos : pos + 7])

    generate = AsyncMock(side_effect=lambda **_: chunks())

    class Client:
        models = SimpleNamespace(generate_content_stream=generate)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            state.closed += 1

    factory = Mock(return_value=SimpleNamespace(aio=Client()))
    monkeypatch.setattr(gemini_service.genai, "Client", factory)
    state.generate, state.factory = generate, factory
    return state


def service(**kwargs):
    settings = Settings(_env_file=None, gemini_api_key="test-only-key", **kwargs)
    return GuideGemini(settings, AILimiter(settings))


async def consume(s, **kwargs):
    return [e async for e in s.stream(A, {"message": "question", **kwargs}, {P})]


def test_stream_official_sdk_and_unicode(sdk):
    result = asyncio.run(consume(service()))
    assert "".join(e["text"] for e in result if e["event"] == "delta") == ANSWER["answer"]
    assert result[-1]["result"].place_ids == [UUID(P)]
    assert sdk.closed == 1
    config = sdk.generate.call_args.kwargs
    assert config["model"] == "gemini-3.8-flash"
    assert config["config"].response_json_schema is None
    assert config["config"].response_schema == provider_schema()
    assert config["config"].max_output_tokens == 4096
    assert config["config"].automatic_function_calling.disable
    assert sdk.factory.call_args.kwargs["api_key"] == "test-only-key"
    assert sdk.factory.call_args.kwargs["http_options"].retry_options.attempts == 1


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "not json",
        json.dumps({**ANSWER, "extra": True}),
        json.dumps({**ANSWER, "place_ids": ["invented"]}),
        json.dumps({**ANSWER, "place_ids": [B]}),
        json.dumps({**ANSWER, "place_ids": [P, P]}),
        json.dumps({**ANSWER, "answer": "https://invented.test"}),
        json.dumps({**ANSWER, "answer": "35.12345, 135.12345"}),
        "x" * 60001,
    ],
)
def test_invalid_model_output_rejected(sdk, raw):
    sdk.raw = raw
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(service()))
    assert e.value.status_code == 502
    assert sdk.closed == 1


@pytest.mark.parametrize(
    "code,status,attempts", [(429, 429, 1), (400, 503, 1), (503, 503, 2), (500, 503, 1)]
)
def test_provider_errors_bounded_and_sanitized(sdk, code, status, attempts):
    sdk.generate.side_effect = errors.APIError(code, {"message": "PRIVATE_KEY_OR_PROMPT"})
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(service()))
    assert e.value.status_code == status
    assert "PRIVATE" not in e.value.detail
    assert sdk.generate.await_count == attempts
    if code == 429:
        assert e.value.headers["Retry-After"] == "60"


def test_one_transient_retry_before_output(sdk):
    async def chunks():
        yield SimpleNamespace(text=sdk.raw)

    sdk.generate.side_effect = [errors.APIError(503, {"message": "temporary"}), chunks()]
    assert asyncio.run(consume(service()))[-1]["event"] == "answer"
    assert sdk.generate.await_count == 2


def test_no_retry_after_output(sdk):
    async def chunks():
        yield SimpleNamespace(text='{"answer":"Басталды')
        raise errors.APIError(503, {"message": "temporary"})

    sdk.generate.side_effect = lambda **_: chunks()
    with pytest.raises(HTTPException):
        asyncio.run(consume(service()))
    assert sdk.generate.await_count == 1


def test_missing_key_does_not_create_sdk(sdk):
    s = Settings(_env_file=None)
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(GuideGemini(s, AILimiter(s))))
    assert e.value.status_code == 503
    sdk.factory.assert_not_called()


def test_timeout_and_cancel_close_sdk_and_release_limit(sdk):
    s = service(gemini_timeout_seconds=1)
    sdk.delay = True
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(s))
    assert e.value.status_code == 504 and s.limiter.active == 0 and sdk.closed == 1

    async def cancelled():
        task = asyncio.create_task(consume(s))
        await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(cancelled())
    assert s.limiter.active == 0 and sdk.closed == 2


def test_disconnect_generator_close_releases_limit(sdk):
    s = service()

    async def stopped():
        async with aclosing(s.stream(A, {}, {P})) as source:
            await anext(source)

    asyncio.run(stopped())
    assert s.limiter.active == 0 and sdk.closed == 1


def test_rate_limit_and_concurrency(sdk):
    s = service(ai_requests_per_minute=1)
    asyncio.run(consume(s))
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(s))
    assert e.value.status_code == 429 and sdk.generate.await_count == 1
    with s.limiter.reserve(B):
        with pytest.raises(HTTPException):
            with s.limiter.reserve("other"):
                with s.limiter.reserve("third"):
                    pass


def test_plan_duration_and_verified_uuid(sdk):
    plan = {
        "title": "Сапар",
        "destination": "Жапония",
        "budget_note": "Бағалар тексерілмеген.",
        "transport_note": "Қоғамдық көлікті тексеріңіз.",
        "days": [
            {
                "activities": [
                    {"period": "morning", "description": "Каталогтағы орын", "place_id": P}
                ]
            }
        ],
    }
    sdk.raw = json.dumps({**ANSWER, "plan": plan})
    assert asyncio.run(consume(service(), requested_days=1))[-1]["result"].plan
    with pytest.raises(HTTPException):
        asyncio.run(consume(service(), requested_days=2))
    plan["days"][0]["activities"][0]["place_id"] = B
    sdk.raw = json.dumps({**ANSWER, "plan": plan})
    with pytest.raises(HTTPException):
        asyncio.run(consume(service()))


def test_retrieval_filters_bounded_no_sql(monkeypatch):
    repo = Mock()
    repo.list.return_value = [PLACE.model_copy(update={"id": UUID(int=i + 1)}) for i in range(50)]
    monkeypatch.setattr(retrieval, "PlacesRepository", lambda _: repo)
    monkeypatch.setattr(
        retrieval,
        "CategoriesRepository",
        lambda _: SimpleNamespace(list=lambda _: [Category(id=C, slug="culture", name="Мәдениет")]),
    )
    rows, payload = retrieval.retrieve(object(), data(), [])
    assert len(rows) == len(payload["places"]) == 8
    assert repo.list.call_args.kwargs["country"] == "Жапония"
    assert "latitude" not in payload["places"][0] and "source_url" not in payload["places"][0]
    rows, _ = retrieval.retrieve(
        object(), data(filters={"city": "Other", "category_id": C, "hidden_gem": True}), []
    )
    assert rows == [] and repo.list.call_args.kwargs["hidden_gem"] is True


def completed(key, **changes):
    return {
        **ANSWER,
        "conversation_id": key,
        "places": [PLACE.model_dump(mode="json")],
        "general_advice_verified": False,
        **changes,
    }


def test_conversation_ownership_context_regeneration():
    db = HistoryDB()
    store, other = Conversations(db.session(A)), Conversations(db.session(B))
    key, history, claim = store.begin(data())
    assert history == [] and other.listing() == []
    for fn in (
        lambda: other.document(key),
        lambda: other.rename(key, "x"),
        lambda: other.delete(key),
        lambda: other.begin(data(conversation_id=key)),
    ):
        with pytest.raises(HTTPException) as e:
            fn()
        assert e.value.status_code == 404
    with pytest.raises(HTTPException):
        store.begin(data(conversation_id=key))
    store.finish(key, data(), completed(key), claim)
    # Reconstructing the request-scoped repository does not lose database history.
    restored = Conversations(db.session(A))
    assert restored.document(key)["messages"][-1]["result"]["places"][0]["id"] == P
    _, history, claim = restored.begin(data(conversation_id=key))
    assert history[0]["text"] == data().message
    restored.release(key, claim)
    _, history, claim = restored.begin(data(conversation_id=key, regenerate=True))
    assert history == []
    restored.finish(key, data(regenerate=True), completed(key), claim)
    assert len(restored.document(key)["messages"]) == 2
    restored.rename(key, "New")
    assert store.document(key)["title"] == "New"
    restored.delete(key)
    assert store.listing() == [] and db.messages == {}


@pytest.mark.parametrize(
    "value", ["a", "x" * 2001, "password=private", "AIza" + "x" * 25, "eyJabc.def.ghi"]
)
def test_input_validation_secrets(value):
    with pytest.raises(ValidationError):
        MessageInput(message=value, external_processing_consent=True)


def test_partial_json_escapes():
    assert partial_answer('{"answer":"Hello\\nworld') == "Hello\nworld"
    assert partial_answer('{"answer":"a\\u04') == "a"
    assert partial_answer('{"answer":"a\\u04d8') == "aӘ"


@pytest.fixture
def api(sdk, monkeypatch):
    app = create_app(Settings(_env_file=None, gemini_api_key="test-only-key"))
    db = HistoryDB()
    app.dependency_overrides[require_session] = lambda: db.session(A)
    monkeypatch.setattr(
        "app.api.guide.retrieve", lambda *args: ([PLACE], {"places": [{"id": P}], "categories": []})
    )
    client = TestClient(app)
    client.history_db = db
    return client


def test_stream_api_history_private_and_backward_compatible(api):
    response = api.post("/api/ai-guide/stream", json=data().model_dump(mode="json"))
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    events = [json.loads(line) for line in response.text.splitlines()]
    assert events[-1]["event"] == "complete"
    result = events[-1]["result"]
    assert result["places"][0]["latitude"] == 35
    key = result["conversation_id"]
    assert (
        api.get("/api/ai-guide/conversations/" + key).json()["messages"][-1]["text"]
        == ANSWER["answer"]
    )
    assert (
        api.put("/api/ai-guide/conversations/" + key, json={"title": "Жаңа атау"}).status_code
        == 204
    )
    assert api.get("/api/ai-guide/conversations").json()["storage"] == "supabase"
    api.app.dependency_overrides[require_session] = lambda: api.history_db.session(B)
    assert api.get("/api/ai-guide/conversations/" + key).status_code == 404
    assert api.delete("/api/ai-guide/conversations/" + key).status_code == 404
    assert api.get("/api/ai-guide/conversations").json()["conversations"] == []
    api.app.dependency_overrides.clear()
    assert api.post("/api/ai-guide/stream", json=data().model_dump(mode="json")).status_code == 401


def test_api_nonstream_and_errors(api, sdk):
    assert (
        api.post("/api/ai-guide/messages", json=data().model_dump(mode="json")).json()["answer"]
        == ANSWER["answer"]
    )
    sdk.generate.side_effect = errors.APIError(429, {"message": "SECRET"})
    response = api.post("/api/ai-guide/stream", json=data().model_dump(mode="json"))
    event = json.loads(response.text.splitlines()[-1])
    assert event == {"event": "error", "status": 429, "retry_after": "60"}
    assert "SECRET" not in response.text
    key = json.loads(response.text.splitlines()[0])["id"]
    assert api.history_db.rows[key]["generation_id"] is None
    assert api.post("/api/ai-guide/plans", json=data().model_dump(mode="json")).status_code == 422
    assert (
        api.post(
            "/api/ai-guide/stream",
            json={**data().model_dump(mode="json"), "external_processing_consent": False},
        ).status_code
        == 422
    )
    api.app.state.settings.gemini_api_key = Settings(_env_file=None).gemini_api_key
    assert api.post("/api/ai-guide/stream", json=data().model_dump(mode="json")).status_code == 503


def test_history_carries_prior_plan_and_is_bounded():
    proposal = {
        **ANSWER,
        "plan": {
            "title": "Plan",
            "destination": "Japan",
            "days": [
                {"activities": [{"period": "morning", "description": "x" * 600, "place_id": P}]}
            ],
        },
    }
    context = build_context(
        [
            {"role": "user", "text": data().message, "result": None},
            {"role": "assistant", "text": ANSWER["answer"], "result": proposal},
        ]
    )
    assert P in context[-1]["text"] and "Previous proposed plan" in context[-1]["text"]
    assert sum(len(m["text"]) for m in context) <= 12000


def test_cancelled_response_unlocks_conversation_without_history(api):
    from app.api.guide import events

    store = Conversations(api.history_db.session(A))
    key, _, claim = store.begin(data())

    async def close():
        req = SimpleNamespace(app=api.app)
        session = api.history_db.session(A)
        async with aclosing(
            events(req, session, data(), (A, key, [PLACE], {}, store, claim))
        ) as source:
            assert (await anext(source))["event"] == "conversation"

    asyncio.run(close())
    assert api.history_db.rows[key]["generation_id"] is None
    assert store.document(key)["messages"] == []


def test_retrieval_failure_does_not_consume_gemini_quota(api, sdk, monkeypatch):
    def fail(*args):
        raise HTTPException(503, "Catalog unavailable")

    monkeypatch.setattr("app.api.guide.retrieve", fail)
    response = api.post("/api/ai-guide/stream", json=data().model_dump(mode="json"))
    assert response.status_code == 503
    assert api.app.state.ai_limiter.active == 0
    assert not any(row["generation_id"] for row in api.history_db.rows.values())
    sdk.factory.assert_not_called()


def test_reject_secret_in_filters():
    with pytest.raises(ValidationError):
        data(filters={"country": "AIza" + "x" * 30})


def test_latest_region_overrides_earlier_country(monkeypatch):
    repo = Mock()
    repo.list.return_value = [PLACE, PLACE.model_copy(update={"id": UUID(B), "country": "Италия"})]
    monkeypatch.setattr(retrieval, "PlacesRepository", lambda _: repo)
    monkeypatch.setattr(
        retrieval, "CategoriesRepository", lambda _: SimpleNamespace(list=lambda _: [])
    )
    query = MessageInput(message="Еуропадағы жасырын орындар", external_processing_consent=True)
    rows, _ = retrieval.retrieve(object(), query, [{"role": "user", "text": "Жапония туралы"}])
    assert [p.country for p in rows] == ["Италия"]
    assert repo.list.call_args.kwargs["country"] is None
    assert repo.list.call_args.kwargs["hidden_gem"] is True


def test_provider_schema_uses_supported_subset():
    wire = json.dumps(provider_schema())
    assert "additionalProperties" not in wire and "$ref" not in wire and "$defs" not in wire
    assert provider_schema()["properties"]["plan"]["nullable"] is True


def test_missing_migration_is_503_before_any_ai(api, sdk):
    api.history_db.missing = True
    assert api.get("/api/ai-guide/conversations").status_code == 503
    assert api.post("/api/ai-guide/stream", json=data().model_dump(mode="json")).status_code == 503
    sdk.factory.assert_not_called()


def test_history_commit_failure_never_emits_complete(api):
    api.history_db.commit_fail = True
    r = api.post("/api/ai-guide/stream", json=data().model_dump(mode="json"))
    events = [json.loads(line) for line in r.text.splitlines()]
    assert events[-1]["event"] == "error" and not any(e["event"] == "complete" for e in events)
    assert not any(api.history_db.messages.values())
    assert not any(v["generation_id"] for v in api.history_db.rows.values())


def test_lost_commit_ack_restores_completed_turn_without_duplicate(api):
    api.history_db.lost_ack = True
    r = api.post("/api/ai-guide/stream", json=data().model_dump(mode="json"))
    events = [json.loads(line) for line in r.text.splitlines()]
    assert events[-1]["event"] == "error"
    key = events[0]["id"]
    document = api.get("/api/ai-guide/conversations/" + key).json()
    assert len(document["messages"]) == 2
    api.history_db.lost_ack = False
    new_app = create_app(Settings(_env_file=None))
    new_app.dependency_overrides[require_session] = lambda: api.history_db.session(A)
    assert TestClient(new_app).get("/api/ai-guide/conversations/" + key).json() == document


def test_stale_generation_cannot_overwrite_history():
    db = HistoryDB()
    store = Conversations(db.session(A))
    key, _, claim = store.begin(data())
    db.rows[key]["generation_id"] = B
    with pytest.raises(HTTPException) as e:
        store.finish(key, data(), completed(key), claim)
    assert e.value.status_code == 409 and not db.messages[key]
    store.release(key, claim)
    assert db.rows[key]["generation_id"] == B


def test_provider_logging_does_not_include_exception_payload(sdk, caplog):
    sdk.generate.side_effect = errors.APIError(400, {"message": "PRIVATE_PROMPT_OR_KEY"})
    with pytest.raises(HTTPException):
        asyncio.run(consume(service()))
    assert "provider status=400" in caplog.text
    assert "PRIVATE_PROMPT_OR_KEY" not in caplog.text


def test_sdk_serializes_supported_native_schema_without_unknown_properties():
    from copy import deepcopy

    from google.genai import models

    wire = models._GenerateContentConfig_to_mldev(
        SimpleNamespace(vertexai=False), {"response_schema": deepcopy(provider_schema())}
    )
    schema = wire["responseSchema"].model_dump(exclude_none=True)
    encoded = json.dumps(schema)
    assert "additional_properties" not in encoded and "$defs" not in encoded
    assert schema["properties"]["answer"]["type"] == "STRING"


def test_structured_plan_and_verified_cards_survive_repository_restart():
    db = HistoryDB()
    store = Conversations(db.session(A))
    key, _, claim = store.begin(data())
    plan = {
        "title": "Жеке сапар",
        "destination": "Жапония",
        "budget_note": "Бағалар тексерілмеген.",
        "transport_note": "Қоғамдық көлік.",
        "days": [
            {"activities": [{"period": "morning", "description": "Қоғамдық орын", "place_id": P}]}
        ],
    }
    store.finish(key, data(), completed(key, plan=plan), claim)
    restored = Conversations(db.session(A)).document(key)["messages"][-1]["result"]
    assert restored["plan"] == plan
    assert restored["places"][0]["id"] == P
    assert restored["places"][0]["source_url"] == str(PLACE.source_url)


def test_secret_in_corrupted_stored_history_is_never_sent_to_gemini(api, sdk):
    store = Conversations(api.history_db.session(A))
    key, _, claim = store.begin(data())
    store.release(key, claim)
    api.history_db.messages[key] = [
        {
            "id": B,
            "conversation_id": key,
            "user_id": A,
            "role": "user",
            "text": "AIza" + "x" * 25,
            "result": None,
            "message_order": 1,
            "created_at": "2026-11-24T00:00:00Z",
        }
    ]
    r = api.post("/api/ai-guide/stream", json=data(conversation_id=key).model_dump(mode="json"))
    assert r.status_code == 503
    sdk.factory.assert_not_called()


def test_simplified_provider_schema_preserves_strict_server_limits():
    wire = json.dumps(provider_schema())
    for key in ("minLength", "maxLength", "minItems", "maxItems", "additionalProperties", "$defs"):
        assert key not in wire
    assert provider_schema()["properties"]["plan"]["nullable"]
    cases = [
        {**ANSWER, "answer": "x" * 12001},
        {**ANSWER, "place_ids": [P] * 9},
        {**ANSWER, "general_advice": ["x"] * 9},
    ]
    plan = {
        "title": "Plan",
        "destination": "Japan",
        "budget_note": "Unverified",
        "transport_note": "Check",
        "days": [{"activities": [{"period": "morning", "description": "x", "place_id": P}]}] * 15,
    }
    cases.append({**ANSWER, "plan": plan})
    for value in cases:
        with pytest.raises(ValidationError):
            GuideAnswer.model_validate(value)


async def good_stream(raw):
    yield SimpleNamespace(text=raw)


def retry_service(sleep, **kwargs):
    settings = Settings(_env_file=None, gemini_api_key="test-only-key", **kwargs)
    return GuideGemini(settings, AILimiter(settings), sleep=sleep)


def test_fallback_503_uses_next_model_without_mutating_primary(sdk):
    sleep = AsyncMock()
    sdk.generate.side_effect = [errors.APIError(503, {"message": "private"}), good_stream(sdk.raw)]
    s = retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])
    answer = asyncio.run(consume(s))[-1]
    assert answer["model"] == "gemini-3.6-flash"
    assert s.settings.gemini_model == "gemini-3.8-flash"
    assert [c.kwargs["model"] for c in sdk.generate.call_args_list] == [
        "gemini-3.8-flash",
        "gemini-3.6-flash",
    ]
    sleep.assert_awaited_once_with(0.5)
    assert len(s.limiter.global_calls) == 1 and s.limiter.active == 0


def test_retry_budget_shared_across_models_and_exponential_backoff_capped(sdk):
    sleep = AsyncMock()
    sdk.generate.side_effect = [errors.APIError(503, {})] * 3 + [good_stream(sdk.raw)]
    s = retry_service(
        sleep,
        gemini_fallback_models=["gemini-3.6-flash", "gemini-3.5-flash"],
        gemini_max_attempts=4,
        gemini_backoff_max_seconds=1,
    )
    assert asyncio.run(consume(s))[-1]["event"] == "answer"
    assert [c.kwargs["model"] for c in sdk.generate.call_args_list] == [
        "gemini-3.8-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash",
    ]
    assert [c.args[0] for c in sleep.await_args_list] == [0.5, 1, 1]


def test_budget_does_not_reset_for_each_fallback(sdk):
    sleep = AsyncMock()
    sdk.generate.side_effect = errors.APIError(503, {})
    s = retry_service(
        sleep,
        gemini_fallback_models=["gemini-3.6-flash", "gemini-3.5-flash"],
        gemini_max_attempts=2,
    )
    with pytest.raises(HTTPException):
        asyncio.run(consume(s))
    assert sdk.generate.await_count == 2 and sleep.await_count == 1


@pytest.mark.parametrize("code", [404, 410, 429, 504])
def test_eligible_errors_fallback_before_output(sdk, code):
    sleep = AsyncMock()
    sdk.generate.side_effect = [errors.APIError(code, {}), good_stream(sdk.raw)]
    assert (
        asyncio.run(consume(retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])))[-1][
            "model"
        ]
        == "gemini-3.6-flash"
    )
    assert sdk.generate.await_count == 2


def test_unknown_model_without_alternative_is_not_retried(sdk):
    sdk.generate.side_effect = errors.APIError(404, {})
    with pytest.raises(HTTPException):
        asyncio.run(consume(retry_service(AsyncMock())))
    assert sdk.generate.await_count == 1


@pytest.mark.parametrize("code", [400, 401, 403, 422, 500])
def test_nonrecoverable_errors_never_switch_model(sdk, code):
    sleep = AsyncMock()
    sdk.generate.side_effect = errors.APIError(code, {"message": "PRIVATE"})
    with pytest.raises(HTTPException):
        asyncio.run(consume(retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])))
    assert sdk.generate.await_count == 1
    sleep.assert_not_awaited()


def test_long_retry_after_is_honored_without_early_retry(sdk):
    import httpx

    sleep = AsyncMock()
    sdk.generate.side_effect = errors.APIError(
        429, {}, httpx.Response(429, headers={"Retry-After": "60"})
    )
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])))
    assert e.value.status_code == 429 and e.value.headers["Retry-After"] == "60"
    assert sdk.generate.await_count == 1
    sleep.assert_not_awaited()


def test_short_retry_after_sets_minimum_backoff(sdk):
    import httpx

    sleep = AsyncMock()
    sdk.generate.side_effect = [
        errors.APIError(429, {}, httpx.Response(429, headers={"Retry-After": "2"})),
        good_stream(sdk.raw),
    ]
    assert asyncio.run(consume(retry_service(sleep)))[-1]["event"] == "answer"
    sleep.assert_awaited_once_with(2)


@pytest.mark.parametrize("code", [429, 503, 404])
def test_no_fallback_after_partial_json_or_user_delta(sdk, code):
    async def partial():
        yield SimpleNamespace(text='{"answer":"Аяқталмаған')
        raise errors.APIError(code, {})

    sdk.generate.side_effect = lambda **_: partial()
    sleep = AsyncMock()
    s = retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])
    with pytest.raises(HTTPException):
        asyncio.run(consume(s))
    assert sdk.generate.await_count == 1
    sleep.assert_not_awaited()
    assert sdk.closed == 1 and s.limiter.active == 0


def test_invalid_structured_answer_is_not_regenerated_on_other_model(sdk):
    sdk.raw = "not valid json"
    sleep = AsyncMock()
    with pytest.raises(HTTPException) as e:
        asyncio.run(consume(retry_service(sleep, gemini_fallback_models=["gemini-3.6-flash"])))
    assert e.value.status_code == 502 and sdk.generate.await_count == 1
    sleep.assert_not_awaited()


def test_invalid_user_request_does_not_spend_any_attempt(api, sdk):
    response = api.post(
        "/api/ai-guide/stream", json={"message": "x", "external_processing_consent": True}
    )
    assert response.status_code == 422
    sdk.factory.assert_not_called()


def test_cancellation_during_backoff_closes_connection_and_releases_slot(sdk):
    sdk.generate.side_effect = errors.APIError(503, {})

    async def cancelled():
        entered = asyncio.Event()

        async def pause(_delay):
            entered.set()
            await asyncio.Future()

        s = retry_service(pause, gemini_fallback_models=["gemini-3.6-flash"])
        task = asyncio.create_task(consume(s))
        await entered.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert s.limiter.active == 0

    asyncio.run(cancelled())
    assert sdk.generate.await_count == 1 and sdk.closed == 1


def test_client_timeout_does_not_trigger_model_switch(sdk):
    sdk.delay = True
    sleep = AsyncMock()
    with pytest.raises(HTTPException) as e:
        asyncio.run(
            consume(
                retry_service(
                    sleep, gemini_timeout_seconds=1, gemini_fallback_models=["gemini-3.6-flash"]
                )
            )
        )
    assert e.value.status_code == 504 and sdk.generate.await_count == 1
    sleep.assert_not_awaited()


def test_explicit_one_attempt_probe_never_falls_back(sdk):
    sdk.generate.side_effect = errors.APIError(503, {})
    s = retry_service(AsyncMock(), gemini_fallback_models=["gemini-3.6-flash"])

    async def one():
        return [e async for e in s.stream(A, {}, {P}, max_attempts=1)]

    with pytest.raises(HTTPException):
        asyncio.run(one())
    assert sdk.generate.await_count == 1


def test_configured_model_order_deduplicates_primary_and_reserves(sdk):
    from app.modules.ai_guide.fallback import candidates

    s = Settings(
        _env_file=None,
        gemini_fallback_models=["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.6-flash"],
    )
    assert candidates(s) == ("gemini-3.8-flash", "gemini-3.6-flash")


@pytest.mark.parametrize(
    "changes",
    [
        {"gemini_max_attempts": 0},
        {"gemini_max_attempts": 6},
        {"gemini_fallback_models": ["gemini-3.5-flash-preview"]},
        {"gemini_fallback_models": ["https://untrusted.test/model"]},
        {"gemini_fallback_models": ["gemini-3.8-pro"]},
        {"gemini_backoff_initial_seconds": 3, "gemini_backoff_max_seconds": 1},
    ],
)
def test_invalid_fallback_config_is_rejected(changes):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **changes)


def test_retry_after_fraction_is_rounded_up_not_early():
    import httpx

    from app.modules.ai_guide.fallback import retry_after_header

    error = errors.APIError(429, {}, httpx.Response(429, headers={"Retry-After": "2.2"}))
    assert retry_after_header(error) == "3"


def test_retry_after_http_date_and_invalid_values(monkeypatch):
    from datetime import datetime, timezone

    import httpx

    from app.modules.ai_guide import fallback

    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 11, 30, tzinfo=timezone.utc)

    monkeypatch.setattr(fallback, "datetime", FixedDatetime)
    error = errors.APIError(
        429, {}, httpx.Response(429, headers={"Retry-After": "Mon, 30 Nov 2026 00:00:02 GMT"})
    )
    assert fallback.retry_after_seconds(error) == 2
    for value in ("nan", "inf", "bad date"):
        error = errors.APIError(429, {}, httpx.Response(429, headers={"Retry-After": value}))
        assert fallback.retry_after_seconds(error) is None
