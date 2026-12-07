from uuid import UUID

from fastapi import HTTPException
from supabase import Client

from app.core.database import database_errors
from app.models.saved import SavedCreate, SavedCreated, SavedEvent, SavedPlace
from app.modules.events.repository import EVENT_FIELDS, EventsRepository
from app.modules.explore.repository import PLACE_FIELDS, PlacesRepository


class SavedRepository:
    def __init__(self, client: Client, user_id: UUID):
        self.client, self.user_id = client, user_id

    def list(self, limit: int, offset: int):
        result = {}
        with database_errors():
            for kind, fields, model in (
                ("place", PLACE_FIELDS, SavedPlace),
                ("event", EVENT_FIELDS, SavedEvent),
            ):
                rows = (
                    self.client.table(f"saved_{kind}s")
                    .select(f"id,user_id,{kind}_id,created_at,{kind}:{kind}s({fields})")
                    .eq("user_id", str(self.user_id))
                    .order("created_at", desc=True)
                    .order("id")
                    .range(offset, offset + limit - 1)
                    .execute()
                    .data
                )
                if any(row.get("user_id") != str(self.user_id) for row in rows):
                    raise HTTPException(403, "Access denied")
                result[f"{kind}s"] = [model.model_validate(row) for row in rows]
        return result

    def create(self, data: SavedCreate):
        with database_errors():
            repo = (
                PlacesRepository(self.client)
                if data.type == "place"
                else EventsRepository(self.client)
            )
            if repo.get(data.item_id) is None:
                raise HTTPException(404, "Published item not found")
            rows = (
                self.client.table(f"saved_{data.type}s")
                .insert({"user_id": str(self.user_id), f"{data.type}_id": str(data.item_id)})
                .execute()
                .data
            )
            if len(rows) != 1 or rows[0].get("user_id") != str(self.user_id):
                raise HTTPException(503, "Database returned invalid data")
            return SavedCreated.model_validate(
                {
                    "id": UUID(rows[0]["id"]),
                    "type": data.type,
                    "item_id": data.item_id,
                    "created_at": rows[0]["created_at"],
                }
            )

    def delete_place(self, place_id: UUID):
        with database_errors():
            rows = (
                self.client.table("saved_places")
                .delete()
                .eq("user_id", str(self.user_id))
                .eq("place_id", str(place_id))
                .execute()
                .data
            )
            if any(row.get("user_id") != str(self.user_id) for row in rows):
                raise HTTPException(403, "Access denied")
            # Idempotent deletion; no foreign owner/id is ever accepted.

    def delete_event(self, event_id: UUID):
        with database_errors():
            rows = (
                self.client.table("saved_events")
                .delete()
                .eq("user_id", str(self.user_id))
                .eq("event_id", str(event_id))
                .execute()
                .data
            )
            if any(row.get("user_id") != str(self.user_id) for row in rows):
                raise HTTPException(403, "Access denied")
