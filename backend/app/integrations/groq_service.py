import asyncio
import base64
import json

import groq
from fastapi import HTTPException
from pydantic import ValidationError

from app.integrations.groq_client import TEXT_MODELS, VISION_MODELS, client
from app.modules.ai_guide.fallback import retry_after_header
from app.modules.ai_guide.gemini_service import partial_answer
from app.modules.ai_guide.prompts import RULES
from app.modules.ai_guide.schemas import GuideAnswer
from app.modules.ai_guide.validation import validate_answer
from app.modules.wildlens.schemas import Analysis
from app.modules.wildlens.service import RULES as VISION_RULES


def provider_error(error):
    if isinstance(getattr(error, "__cause__", None), HTTPException):
        return error.__cause__
    code = getattr(error, "status_code", None)
    status = 429 if code == 429 else 504 if isinstance(error, groq.APITimeoutError) else 503
    if code in {400, 422}:
        status = 502  # Bad provider schema/prompt is not fixed by changing providers.
    exc = HTTPException(
        status,
        "AI provider unavailable",
        headers={"Retry-After": retry_after_header(error)} if status == 429 else None,
    )
    exc.provider_retryable = code in {429, 503, 504, 404, 410} or isinstance(
        error, groq.APIConnectionError
    )
    return exc


class GroqService:
    def __init__(self, settings, limiter, *, client_factory=client):
        self.settings, self.limiter, self.client_factory = settings, limiter, client_factory

    async def stream(self, owner, payload, allowed, *, max_attempts=None, on_output=None):
        s = self.settings
        if s.groq_model not in TEXT_MODELS:
            raise HTTPException(503, "Groq model has not been verified as a Free Plan candidate")
        with self.limiter.reserve(owner):
            try:
                async with asyncio.timeout(s.groq_timeout_seconds), self.client_factory(s) as sdk:
                    # Groq strict Structured Outputs does not support streaming. JSON Object
                    # mode streams; the identical strict Pydantic/domain validation runs at end.
                    schema = GuideAnswer.model_json_schema()
                    contract = ""
                    if allowed:
                        schema["properties"]["place_ids"]["items"] = {
                            "type": "string",
                            "enum": sorted(allowed),
                        }
                        schema["$defs"]["Activity"]["properties"]["place_id"] = {
                            "anyOf": [{"type": "string", "enum": sorted(allowed)}, {"type": "null"}]
                        }
                    days = payload.get("requested_days")
                    if days:
                        schema["properties"]["plan"] = {"$ref": "#/$defs/TravelPlan"}
                        schema["$defs"]["TravelPlan"]["properties"]["days"].update(
                            minItems=days, maxItems=days
                        )
                        schema["required"] = list(schema["properties"])
                        contract = (
                            "\nServer planning contract: requested_days is set. Return a non-null "
                            "provisional plan with exactly that many days. When preferences are "
                            "missing state assumptions and ask in clarification, but still provide "
                            "a conservative proposal using catalog IDs only. "
                            "Never invent prices or ETAs."
                        )
                    messages = [
                        {
                            "role": "system",
                            "content": RULES
                            + contract
                            + "\nReturn a JSON object matching: "
                            + json.dumps(schema),
                        },
                        {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
                    ]
                    if days:

                        def strict(node):
                            if isinstance(node, list):
                                return [strict(v) for v in node]
                            if not isinstance(node, dict):
                                return node
                            node = {
                                k: (
                                    {name: strict(value) for name, value in v.items()}
                                    if k in {"properties", "$defs"}
                                    else strict(v)
                                )
                                for k, v in node.items()
                                if k
                                not in {
                                    "title",
                                    "default",
                                    "format",
                                    "minLength",
                                    "maxLength",
                                    "minItems",
                                    "maxItems",
                                    "minimum",
                                    "maximum",
                                }
                            }
                            if node.get("type") == "object":
                                node["additionalProperties"] = False
                                node["required"] = list(node.get("properties", {}))
                            return node

                        response = await sdk.chat.completions.create(
                            model=s.groq_model,
                            messages=messages,
                            stream=False,
                            response_format={
                                "type": "json_schema",
                                "json_schema": {
                                    "name": "travel_plan",
                                    "strict": True,
                                    "schema": strict(schema),
                                },
                            },
                            max_completion_tokens=s.groq_max_output_tokens,
                            reasoning_effort="low",
                            temperature=0.2,
                        )
                        if on_output:
                            on_output()
                        choice = response.choices[0]
                        if choice.finish_reason != "stop" or not choice.message.content:
                            raise HTTPException(502, "AI output incomplete or refused")
                        raw = choice.message.content
                        if len(raw) > 60000:
                            raise HTTPException(502, "AI response too large")
                    else:
                        source = await sdk.chat.completions.create(
                            model=s.groq_model,
                            messages=messages,
                            stream=True,
                            response_format={"type": "json_object"},
                            max_completion_tokens=s.groq_max_output_tokens,
                            reasoning_effort="low",
                            temperature=0.2,
                        )
                        raw, emitted, finished = "", "", False
                        async with source:
                            async for chunk in source:
                                for choice in chunk.choices:
                                    text = choice.delta.content or ""
                                    if (
                                        text or getattr(choice.delta, "reasoning", None)
                                    ) and on_output:
                                        on_output()
                                    raw += text
                                    if len(raw) > 60000:
                                        raise HTTPException(502, "AI response too large")
                                    if choice.finish_reason == "stop":
                                        finished = True
                                    elif choice.finish_reason:
                                        raise HTTPException(502, "AI output incomplete or refused")
                                    partial = partial_answer(raw)
                                    if len(partial) > 12000:
                                        raise HTTPException(502, "AI response too large")
                                    if partial.startswith(emitted) and len(partial) > len(emitted):
                                        yield {"event": "delta", "text": partial[len(emitted) :]}
                                        emitted = partial
                        if not finished:
                            raise HTTPException(502, "AI output incomplete")
                    result = validate_answer(raw, allowed, payload)
                    if s.groq_api_key.get_secret_value() in result.model_dump_json():
                        raise HTTPException(502, "Unsupported AI content")
                    if days:
                        yield {"event": "delta", "text": result.answer}
                    yield {"event": "answer", "result": result, "model": s.groq_model}
            except groq.APIError as exc:
                raise provider_error(exc) from None
            except TimeoutError:
                raise HTTPException(504, "AI response timed out") from None

    async def analyze(self, owner, image, hint, *, max_attempts=None, on_output=None):
        s = self.settings
        if s.groq_vision_model not in VISION_MODELS:
            raise HTTPException(503, "Groq vision model is not configured")
        with self.limiter.reserve(owner):
            try:
                async with asyncio.timeout(s.groq_timeout_seconds), self.client_factory(s) as sdk:
                    response = await sdk.chat.completions.create(
                        model=s.groq_vision_model,
                        stream=False,
                        messages=[
                            {"role": "system", "content": VISION_RULES},
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": json.dumps({"hint": hint})},
                                    {
                                        "type": "image_url",
                                        "image_url": {
                                            "url": "data:image/jpeg;base64,"
                                            + base64.b64encode(image).decode()
                                        },
                                    },
                                ],
                            },
                        ],
                        response_format={
                            "type": "json_schema",
                            "json_schema": {
                                "name": "wildlens",
                                "strict": False,
                                "schema": Analysis.model_json_schema(),
                            },
                        },
                        max_completion_tokens=s.groq_max_output_tokens,
                        temperature=0.2,
                        reasoning_effort="none",
                    )
                    if on_output:
                        on_output()
                    c = response.choices[0]
                    if (
                        c.finish_reason != "stop"
                        or not c.message.content
                        or len(c.message.content) > 16000
                    ):
                        raise HTTPException(502, "Invalid WildLens output")
                    result = Analysis.model_validate_json(c.message.content)
                    if s.groq_api_key.get_secret_value() in result.model_dump_json():
                        raise HTTPException(502, "Invalid WildLens output")
                    return result
            except groq.APIError as exc:
                raise provider_error(exc) from None
            except (ValidationError, ValueError, IndexError):
                raise HTTPException(502, "Invalid WildLens output") from None
            except TimeoutError:
                raise HTTPException(504, "WildLens timed out") from None
