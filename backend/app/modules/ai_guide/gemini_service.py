import asyncio
import json
import logging
import re
from contextlib import aclosing

from fastapi import HTTPException
from google import genai
from google.genai import errors, types

from app.modules.ai_guide.fallback import candidates, retry_after_header, retry_delay
from app.modules.ai_guide.prompts import RULES
from app.modules.ai_guide.schemas import provider_schema
from app.modules.ai_guide.validation import validate_answer

logger = logging.getLogger(__name__)


def partial_answer(raw):
    match = re.search(r'"answer"\s*:\s*"((?:[^"\\]|\\.)*)', raw, re.S)
    if not match:
        return ""
    value = match.group(1)
    # Decode only complete JSON escape sequences, never display raw JSON.
    while value:
        try:
            return json.loads('"' + value + '"')
        except (ValueError, json.JSONDecodeError):
            value = value[:-1]
    return ""


class GuideGemini:
    def __init__(self, settings, limiter, *, sleep=asyncio.sleep):
        self.settings, self.limiter = settings, limiter
        self.sleep = sleep

    async def stream(self, owner, payload, allowed, *, max_attempts=None, on_output=None):
        key = self.settings.gemini_api_key.get_secret_value()
        if not key:
            raise HTTPException(503, "AI service is not configured")
        with self.limiter.reserve(owner):
            try:
                async with asyncio.timeout(self.settings.gemini_timeout_seconds):
                    async with genai.Client(
                        api_key=key,
                        vertexai=False,
                        http_options=types.HttpOptions(
                            timeout=self.settings.gemini_timeout_seconds * 1000,
                            retry_options=types.HttpRetryOptions(attempts=1),
                        ),
                    ).aio as client:
                        # SDK retries are off; total attempts span all configured models.
                        raw, emitted = "", ""
                        models = candidates(self.settings)
                        model_index = 0
                        max_attempts = (
                            self.settings.gemini_max_attempts
                            if max_attempts is None
                            else max(1, min(max_attempts, self.settings.gemini_max_attempts))
                        )
                        for attempt in range(max_attempts):
                            try:
                                source = await client.models.generate_content_stream(
                                    model=models[model_index],
                                    contents=types.Content(
                                        role="user",
                                        parts=[
                                            types.Part.from_text(
                                                text=json.dumps(payload, ensure_ascii=False)
                                            )
                                        ],
                                    ),
                                    config=types.GenerateContentConfig(
                                        system_instruction=RULES,
                                        response_mime_type="application/json",
                                        response_schema=provider_schema(),
                                        max_output_tokens=self.settings.gemini_max_output_tokens,
                                        temperature=0.2,
                                        automatic_function_calling=types.AutomaticFunctionCallingConfig(
                                            disable=True
                                        ),
                                    ),
                                )
                                async with aclosing(source):
                                    async for chunk in source:
                                        if chunk.text and on_output:
                                            on_output()
                                        raw += chunk.text or ""
                                        if len(raw) > 60000:
                                            raise HTTPException(502, "AI response too large")
                                        text = partial_answer(raw)
                                        if len(text) > 12000:
                                            raise HTTPException(502, "AI response too large")
                                        if text.startswith(emitted) and len(text) > len(emitted):
                                            yield {"event": "delta", "text": text[len(emitted) :]}
                                            emitted = text
                                break
                            except errors.APIError as exc:
                                # Never regenerate after any provider output.
                                if raw or emitted or attempt + 1 >= max_attempts:
                                    raise
                                has_next = model_index + 1 < len(models)
                                delay = retry_delay(self.settings, attempt, exc, has_next)
                                if delay is None:
                                    raise
                                if has_next:
                                    model_index += 1
                                logger.info(
                                    "Gemini retry status=%s next_model=%s attempt=%s",
                                    exc.code,
                                    models[model_index],
                                    attempt + 2,
                                )
                                await self.sleep(delay)
                                continue
                        result = validate_answer(raw, allowed, payload)
                        yield {"event": "answer", "result": result, "model": models[model_index]}
            except TimeoutError:
                raise HTTPException(504, "AI response timed out") from None
            except errors.APIError as exc:
                logger.warning("Gemini request failed (provider status=%s)", exc.code)
                if exc.code == 429:
                    raise HTTPException(
                        429,
                        "AI provider quota reached",
                        headers={"Retry-After": retry_after_header(exc)},
                    ) from None
                if exc.code == 504:
                    raise HTTPException(504, "AI provider deadline exceeded") from None
                error = HTTPException(503, "AI provider unavailable")
                error.provider_retryable = exc.code in {503, 404, 410}
                raise error from None
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(503, "AI connection failed") from None
