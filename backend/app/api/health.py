from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter()


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "locallens-api"
    version: str = "0.1.0"
    supabase_configured: bool


@router.get("/health", response_model=HealthResponse, tags=["health"])
def health(request: Request) -> HealthResponse:
    """Liveness only. Does not check database availability."""
    return HealthResponse(supabase_configured=request.app.state.settings.supabase_configured)
