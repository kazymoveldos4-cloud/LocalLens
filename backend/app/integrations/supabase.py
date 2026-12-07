"""Compatibility imports; clients remain request-scoped and governed by RLS."""

from app.integrations.supabase_client import create_public_client, create_scoped_client

__all__ = ["create_public_client", "create_scoped_client"]
