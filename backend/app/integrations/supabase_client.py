import httpx
from supabase import Client, ClientOptions, create_client

from app.core.config import Settings


def create_public_client(
    settings: Settings, transport: httpx.Client | None = None
) -> Client | None:
    """Fresh anonymous client governed by RLS; never authorize private data with it."""
    if not settings.supabase_configured:
        return None
    return create_client(
        settings.supabase_url,
        settings.supabase_publishable_key.get_secret_value(),
        options=ClientOptions(
            auto_refresh_token=False,
            persist_session=False,
            httpx_client=transport,
        ),
    )


def create_scoped_client(
    settings: Settings,
    access_token: str,
    transport: httpx.Client,
) -> Client:
    """Request-only JWT client. Use via require_session, which verifies the token first.

    Not a service_role connection. The caller owns/closes the supplied transport.
    Never cache this client or mutate a global user's session.
    """
    if not settings.supabase_configured:
        raise ValueError("Supabase is not configured")
    return create_client(
        settings.supabase_url,
        settings.supabase_publishable_key.get_secret_value(),
        options=ClientOptions(
            auto_refresh_token=False,
            persist_session=False,
            headers={"Authorization": f"Bearer {access_token}"},
            httpx_client=transport,
        ),
    )
