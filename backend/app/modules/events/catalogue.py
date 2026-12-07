from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException

from app.core.database import database_errors
from app.modules.events.schemas import LiveEvent


class TopEventsRepository:
    def __init__(self, client, owner=None):
        self.client, self.owner = client, str(owner) if owner else None

    def ready(self):
        with database_errors():
            self.client.table("events").select(
                "id,source,external_id,event_payload,expires_at"
            ).limit(1).execute()

    def registered(self, events):
        if not events:
            return events
        if len({e.source for e in events}) != 1:
            raise HTTPException(502, "Mixed provider batch")
        with database_errors():
            rows = (
                self.client.table("events")
                .select("id,external_id")
                .eq("source", events[0].source)
                .eq("is_published", True)
                .in_("external_id", [e.external_id for e in events])
                .execute()
                .data
            )
            found = {r["external_id"]: r["id"] for r in rows}
            return [
                e.model_copy(update={"id": UUID(found[e.external_id]), "catalogued": True})
                if e.external_id in found
                else e.model_copy(update={"catalogued": False})
                for e in events
            ]

    def get(self, key):
        with database_errors():
            rows = (
                self.client.table("events")
                .select("id,event_payload")
                .eq("id", str(key))
                .eq("is_published", True)
                .gt("expires_at", datetime.now(timezone.utc).isoformat())
                .limit(1)
                .execute()
                .data
            )
            if not rows or not isinstance(rows[0].get("event_payload"), dict):
                return None
            event = LiveEvent.model_validate(
                {**rows[0]["event_payload"], "id": rows[0]["id"], "catalogued": True}
            )
            if event.source == "catalog":
                from app.modules.events.providers.catalog import current_phase

                return event.model_copy(update={"phase": current_phase(event)})
            return event

    def saved(self, limit, offset):
        with database_errors():
            rows = (
                self.client.table("saved_events")
                .select("id,user_id,event_id,created_at")
                .eq("user_id", self.owner)
                .order("created_at", desc=True)
                .order("id")
                .range(offset, offset + limit - 1)
                .execute()
                .data
            )
            if any(r["user_id"] != self.owner for r in rows):
                raise HTTPException(403, "Access denied")
            return [
                {
                    "id": r["id"],
                    "event_id": r["event_id"],
                    "created_at": r["created_at"],
                    "event": self.get(r["event_id"]),
                }
                for r in rows
            ]
