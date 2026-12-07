from collections.abc import Iterator
from contextlib import contextmanager

import httpx
from fastapi import HTTPException, Request
from postgrest.exceptions import APIError
from pydantic import ValidationError
from supabase import Client

from app.core.auth import create_auth_transport
from app.integrations.supabase_client import create_public_client


@contextmanager
def database_errors():
    """Never return raw Postgres details, query strings, tokens or provider bodies."""
    try:
        yield
    except APIError as exc:
        code = exc.code
        if code in {"23505", "40001"}:
            raise HTTPException(409, "Record already exists") from None
        if code in {"23503", "23514", "22023", "22P02", "22007", "22008"}:
            raise HTTPException(422, "Invalid reference or data") from None
        if code in {"42501", "PGRST301", "PGRST302", "PGRST303"}:
            raise HTTPException(403, "Access denied") from None
        raise HTTPException(503, "Database unavailable or schema not installed") from None
    except (httpx.HTTPError, ValidationError, ValueError, TypeError, KeyError):
        raise HTTPException(503, "Database unavailable or returned invalid data") from None


def public_database(request: Request) -> Iterator[Client]:
    settings = request.app.state.settings
    if not settings.supabase_configured:
        raise HTTPException(503, "Supabase is not configured")
    with create_auth_transport() as transport:
        with database_errors():
            client = create_public_client(settings, transport)
        yield client
