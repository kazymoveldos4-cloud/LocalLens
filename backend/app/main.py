from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.ai import router as ai_router
from app.api.auth import router as auth_router
from app.api.data import router as data_router
from app.api.guide import router as guide_router
from app.api.health import router as health_router
from app.core.ai_limits import AILimiter
from app.core.body_limit import APIBodyLimitMiddleware
from app.core.config import Settings
from app.integrations.ai_dispatch import MultiProvider
from app.integrations.legacy_ai import LegacyAI
from app.modules.events.cache import ExpiringCache
from app.modules.events.providers.factory import make_provider
from app.modules.events.quota import EventsQuota
from app.modules.events.router import router as events_router
from app.modules.events.service import EventsService
from app.modules.wildlens.router import router as wildlens_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    app = FastAPI(
        title="LocalLens API",
        version="0.1.0",
        docs_url="/docs" if settings.app_env not in {"production", "desktop"} else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.app_env not in {"production", "desktop"} else None,
    )
    app.state.settings = settings
    app.state.ai_limiter = AILimiter(settings)
    app.state.gemini = LegacyAI(settings, app.state.ai_limiter)
    app.state.guide_gemini = MultiProvider(settings, app.state.ai_limiter)
    app.state.wildlens = MultiProvider(settings, app.state.ai_limiter, vision=True)
    app.state.events = EventsService(settings, make_provider(settings, EventsQuota(settings)))
    app.state.event_details = ExpiringCache(settings.events_cache_ttl_seconds, 2048)
    app.state.event_images = ExpiringCache(300, 32)
    import asyncio

    app.state.event_image_gate = asyncio.Semaphore(2)
    app.add_middleware(APIBodyLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-AI-Consent", "X-WildLens-Hint"],
    )
    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(ai_router, prefix="/api")
    app.include_router(guide_router, prefix="/api")
    app.include_router(data_router, prefix="/api")
    app.include_router(wildlens_router, prefix="/api")
    app.include_router(events_router, prefix="/api")
    return app


app = create_app()
