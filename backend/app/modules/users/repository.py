from uuid import UUID

from fastapi import HTTPException
from supabase import Client

from app.core.database import database_errors
from app.models.users import Profile


class ProfilesRepository:
    def __init__(self, client: Client, user_id: UUID):
        self.client, self.user_id = client, user_id

    def get(self):
        with database_errors():
            rows = (
                self.client.table("profiles")
                .select("id,display_name,locale")
                .eq("id", str(self.user_id))
                .limit(1)
                .execute()
                .data
            )
            if not rows:
                return None
            profile = Profile.model_validate(rows[0])
            if profile.id != self.user_id:
                raise HTTPException(403, "Access denied")
            return profile
