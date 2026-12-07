from datetime import datetime
from uuid import UUID

from supabase import Client

from app.core.database import database_errors
from app.models.catalog import Event

EVENT_FIELDS = (
    "id,name,country,city,description,category_id,starts_at,ends_at,source_url,verified_at"
)


class EventsRepository:
    def __init__(self, client: Client):
        self.client = client

    def list(
        self,
        limit: int,
        offset: int,
        country: str | None = None,
        category_id: UUID | None = None,
        starts_after: datetime | None = None,
        starts_before: datetime | None = None,
    ):
        with database_errors():
            query = self.client.table("events").select(EVENT_FIELDS).eq("is_published", True)
            if country is not None:
                query = query.eq("country", country)
            if category_id is not None:
                query = query.eq("category_id", str(category_id))
            if starts_after is not None:
                query = query.gte("starts_at", starts_after.isoformat())
            if starts_before is not None:
                query = query.lte("starts_at", starts_before.isoformat())
            rows = query.order("id").range(offset, offset + limit - 1).execute().data
            return [Event.model_validate(row) for row in rows]

    def get(self, event_id: UUID):
        with database_errors():
            rows = (
                self.client.table("events")
                .select(EVENT_FIELDS)
                .eq("id", str(event_id))
                .eq("is_published", True)
                .limit(1)
                .execute()
                .data
            )
            return Event.model_validate(rows[0]) if rows else None
