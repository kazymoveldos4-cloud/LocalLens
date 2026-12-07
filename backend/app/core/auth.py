from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client
from supabase_auth.errors import AuthApiError, AuthError

from app.integrations.supabase_client import create_scoped_client

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedSession:
    user_id: UUID
    client: Client
    email: str | None = None
    display_name: str | None = None


def create_auth_transport() -> httpx.Client:
    return httpx.Client(timeout=10.0, follow_redirects=False)


def unauthorized() -> HTTPException:
    return HTTPException(
        401, "Invalid or missing access token", headers={"WWW-Authenticate": "Bearer"}
    )


def require_session(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Iterator[AuthenticatedSession]:
    # Never accept identity from a query parameter, user_id header or decoded unsigned JWT.
    if credentials is None or len(credentials.credentials) > 8192:
        raise unauthorized()
    settings = request.app.state.settings
    if not settings.supabase_configured:
        raise HTTPException(503, "Authentication is not configured")
    with create_auth_transport() as transport:
        client = create_scoped_client(settings, credentials.credentials, transport)
        try:
            response = client.auth.get_user(credentials.credentials)
        except AuthApiError as exc:
            if exc.status in {400, 401, 403, 404, 422}:
                raise unauthorized() from None
            raise HTTPException(503, "Authentication service unavailable") from None
        except (AuthError, httpx.HTTPError):
            raise HTTPException(503, "Authentication service unavailable") from None
        if response is None or response.user is None:
            raise unauthorized()
        try:
            user_id = UUID(response.user.id)
        except (ValueError, TypeError, AttributeError):
            raise unauthorized() from None
        # The client carries the same verified JWT for PostgREST/Storage RLS.
        # The shared transport is closed at the end of the request.
        name = response.user.user_metadata.get("display_name")
        yield AuthenticatedSession(
            user_id=user_id,
            client=client,
            email=response.user.email,
            display_name=name[:100] if isinstance(name, str) else None,
        )
