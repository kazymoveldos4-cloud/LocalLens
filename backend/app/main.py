from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.ai import router as ai_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.core.ai_limits import AILimiter
from app.core.body_limit import APIBodyLimitMiddleware
from app.core.config import Settings
from app.integrations.gemini_client import GeminiClient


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
    app.state.gemini = GeminiClient(settings, app.state.ai_limiter)
    app.add_middleware(APIBodyLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-AI-Consent"],
    )
    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(ai_router, prefix="/api")
    return app


app = create_app()
