from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from app.core.auth import AuthenticatedSession, require_session

router = APIRouter()


class CurrentUser(BaseModel):
    id: UUID


@router.get("/auth/me", response_model=CurrentUser, tags=["auth"])
def current_user(
    session: Annotated[AuthenticatedSession, Depends(require_session)],
    response: Response,
) -> CurrentUser:
    """Read-only identity check. No email, metadata, tokens or database changes."""
    response.headers["Cache-Control"] = "no-store"
    return CurrentUser(id=session.user_id)
