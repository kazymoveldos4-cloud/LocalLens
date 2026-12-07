"""One logical quota reservation and bounded cross-provider fallback, never after output."""

import asyncio
from contextlib import aclosing, nullcontext

from fastapi import HTTPException

from app.integrations.groq_client import TEXT_MODELS, VISION_MODELS
from app.integrations.groq_service import GroqService
from app.modules.ai_guide.fallback import retry_after_seconds
from app.modules.ai_guide.gemini_service import GuideGemini
from app.modules.wildlens.service import WildLensService


class NoQuota:
    def reserve(self, owner):
        return nullcontext()


def configured(s, *, vision=False, provider=None):
    provider = provider or (s.wildlens_provider if vision else s.ai_provider)
    if provider == "groq":
        return bool(
            s.groq_api_key.get_secret_value()
            and s.groq_free_plan_confirmed
            and (s.groq_vision_model in VISION_MODELS if vision else s.groq_model in TEXT_MODELS)
        )
    return bool(
        s.gemini_api_key.get_secret_value() and (s.wildlens_model if vision else s.gemini_model)
    )


class MultiProvider:
    def __init__(self, settings, limiter, *, vision=False, providers=None, sleep=asyncio.sleep):
        self.settings, self.limiter, self.vision, self.sleep = settings, limiter, vision, sleep
        self.providers = providers

    def choices(self):
        s = self.settings
        primary = s.wildlens_provider if self.vision else s.ai_provider
        alternatives = s.wildlens_fallback_providers if self.vision else s.ai_fallback_providers
        choices = [
            p
            for p in dict.fromkeys([primary, *alternatives])
            if configured(s, vision=self.vision, provider=p)
        ]
        if not choices or not configured(s, vision=self.vision, provider=primary):
            raise HTTPException(503, "AI service is not configured")
        expanded = []
        for name in choices:
            if name == "gemini":
                models = (
                    [s.wildlens_model, *s.wildlens_fallback_models]
                    if self.vision
                    else [s.gemini_model, *s.gemini_fallback_models]
                )
            else:
                models = (
                    [s.groq_vision_model]
                    if self.vision
                    else [s.groq_model, *s.groq_fallback_models]
                )
            for model in dict.fromkeys(models):
                if name != "groq" or model in (VISION_MODELS if self.vision else TEXT_MODELS):
                    expanded.append((name, model))
        return expanded

    def provider(self, name, model):
        if self.providers is not None:
            return self.providers[name]
        key = "groq_vision_model" if self.vision else "groq_model"
        if name == "gemini":
            key = "wildlens_model" if self.vision else "gemini_model"
        policy = self.settings.model_copy(update={key: model})
        if name == "groq":
            return GroqService(policy, NoQuota())
        return WildLensService(policy, NoQuota()) if self.vision else GuideGemini(policy, NoQuota())

    async def pause(self, exc, attempt, output, has_next):
        if (
            output
            or not has_next
            or not getattr(exc, "provider_retryable", True)
            or exc.status_code not in {429, 503, 504, 404, 410}
        ):
            raise exc
        # Do not bypass a provider's cooldown or reinterpret local authorization exhaustion.
        if exc.detail == "Groq authorized request budget exhausted":
            raise exc
        seconds = retry_after_seconds(exc)
        if seconds is None and exc.headers:
            from types import SimpleNamespace

            seconds = retry_after_seconds(
                SimpleNamespace(response=SimpleNamespace(headers=exc.headers))
            )
        if seconds is not None and seconds > self.settings.gemini_backoff_max_seconds:
            raise exc
        await self.sleep(
            max(
                seconds or 0,
                min(
                    self.settings.gemini_backoff_max_seconds,
                    self.settings.gemini_backoff_initial_seconds * 2**attempt,
                ),
            )
        )

    async def stream(self, owner, payload, allowed, *, max_attempts=None):
        try:
            async with aclosing(self._stream(owner, payload, allowed)) as source:
                async for event in source:
                    yield event
        except TimeoutError:
            raise HTTPException(504, "AI response timed out") from None

    async def _stream(self, owner, payload, allowed):
        choices = self.choices()
        output = False

        def mark():
            nonlocal output
            output = True

        with self.limiter.reserve(owner):
            async with asyncio.timeout(
                max(self.settings.groq_timeout_seconds, self.settings.gemini_timeout_seconds)
            ):
                for attempt in range(self.settings.ai_provider_max_attempts):
                    name, model = choices[min(attempt, len(choices) - 1)]
                    try:
                        async with aclosing(
                            self.provider(name, model).stream(
                                owner, payload, allowed, max_attempts=1, on_output=mark
                            )
                        ) as source:
                            async for event in source:
                                mark()
                                yield event
                        return
                    except HTTPException as exc:
                        await self.pause(
                            exc,
                            attempt,
                            output,
                            attempt + 1 < min(len(choices), self.settings.ai_provider_max_attempts),
                        )

    async def analyze(self, owner, image, hint):
        choices = self.choices()
        output = False

        def mark():
            nonlocal output
            output = True

        with self.limiter.reserve(owner):
            try:
                async with asyncio.timeout(
                    max(self.settings.groq_timeout_seconds, self.settings.gemini_timeout_seconds)
                ):
                    for attempt, (name, model) in enumerate(
                        choices[: self.settings.ai_provider_max_attempts]
                    ):
                        try:
                            return await self.provider(name, model).analyze(
                                owner, image, hint, max_attempts=1, on_output=mark
                            )
                        except HTTPException as exc:
                            await self.pause(
                                exc,
                                attempt,
                                output,
                                attempt + 1
                                < min(len(choices), self.settings.ai_provider_max_attempts),
                            )
            except TimeoutError:
                raise HTTPException(504, "WildLens timed out") from None
