from supabase import Client, ClientOptions, create_client

from app.core.config import Settings


def create_public_client(settings: Settings) -> Client | None:
    """Fresh anonymous client subject to RLS, never a service_role connection.

    Future private endpoints must verify the user JWT and use a request-scoped
    authenticated client. Anonymous access cannot authorize private user data.
    """
    if not settings.supabase_configured:
        return None
    return create_client(
        settings.supabase_url,
        settings.supabase_publishable_key.get_secret_value(),
        options=ClientOptions(auto_refresh_token=False, persist_session=False),
    )
