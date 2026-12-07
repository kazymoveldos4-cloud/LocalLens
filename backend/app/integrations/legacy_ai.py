"""Compatibility endpoints follow the selected provider; never silently invoke Gemini."""

import asyncio
import base64
import json

import groq
from fastapi import HTTPException
from pydantic import ValidationError

from app.integrations.gemini_client import RULES, GeminiClient, Narrative
from app.integrations.groq_client import TEXT_MODELS, VISION_MODELS, client
from app.integrations.groq_service import provider_error


class LegacyAI:
    def __init__(self, settings, limiter):
        self.settings, self.limiter = settings, limiter

    async def generate(self, user_id, schema, instruction, payload, allowed_ids, image=None):
        s = self.settings
        provider = s.wildlens_provider if image is not None else s.ai_provider
        if provider == "gemini":
            return await GeminiClient(s, self.limiter).generate(
                user_id, schema, instruction, payload, allowed_ids, image
            )
        model = s.groq_vision_model if image is not None else s.groq_model
        if model not in (VISION_MODELS if image is not None else TEXT_MODELS):
            raise HTTPException(503, "AI model is not configured")
        content = json.dumps(payload, ensure_ascii=False)
        if image is not None:
            content = [
                {"type": "text", "text": content},
                {
                    "type": "image_url",
                    "image_url": {
                        "url": "data:image/jpeg;base64," + base64.b64encode(image).decode()
                    },
                },
            ]
        with self.limiter.reserve(user_id):
            try:
                async with asyncio.timeout(s.groq_timeout_seconds), client(s) as sdk:
                    response = await sdk.chat.completions.create(
                        model=model,
                        stream=False,
                        messages=[
                            {"role": "system", "content": RULES + instruction},
                            {"role": "user", "content": content},
                        ],
                        response_format={
                            "type": "json_schema",
                            "json_schema": {
                                "name": "legacy_travel",
                                "strict": False,
                                "schema": schema.model_json_schema(),
                            },
                        },
                        max_completion_tokens=s.groq_max_output_tokens,
                        temperature=0.2,
                    )
                    c = response.choices[0]
                    if (
                        c.finish_reason != "stop"
                        or not c.message.content
                        or len(c.message.content) > 20000
                    ):
                        raise HTTPException(502, "Invalid AI answer")
                    result = schema.model_validate_json(c.message.content)
                    ids = (
                        result.place_ids
                        if isinstance(result, Narrative)
                        else [m.place_id for m in result.matches]
                    )
                    if not set(ids).issubset(allowed_ids) or len(ids) != len(set(ids)):
                        raise HTTPException(502, "Unverified catalog identifier")
                    if s.groq_api_key.get_secret_value() in result.model_dump_json():
                        raise HTTPException(502, "Invalid AI answer")
                    return result
            except groq.APIError as exc:
                raise provider_error(exc) from None
            except (ValidationError, ValueError, IndexError):
                raise HTTPException(502, "Invalid AI answer") from None
            except TimeoutError:
                raise HTTPException(504, "AI timed out") from None
