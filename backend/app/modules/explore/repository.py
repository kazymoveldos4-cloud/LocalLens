from uuid import UUID

from supabase import Client

from app.core.database import database_errors
from app.models.catalog import Category, Place

PLACE_FIELDS = (
    "id,name,country,city,description,latitude,longitude,source_url,coordinate_source_url,"
    "category_id,is_hidden_gem,is_public_landmark,culture_tags,verified_at"
)


class PlacesRepository:
    def __init__(self, client: Client):
        self.client = client

    def list(
        self,
        limit: int,
        offset: int,
        country: str | None = None,
        category_id: UUID | None = None,
        hidden_gem: bool | None = None,
        q: str | None = None,
    ):
        with database_errors():
            query = self.client.table("places").select(PLACE_FIELDS).eq("is_published", True)
            if q:
                # q is validated before interpolation into PostgREST filter grammar.
                query = query.or_(f"name.ilike.%{q}%,country.ilike.%{q}%")
            if country is not None:
                query = query.eq("country", country)
            if category_id is not None:
                query = query.eq("category_id", str(category_id))
            if hidden_gem is not None:
                query = query.eq("is_hidden_gem", hidden_gem)
            rows = query.order("id").range(offset, offset + limit - 1).execute().data
            return [Place.model_validate(row) for row in rows]

    def get(self, place_id: UUID):
        with database_errors():
            rows = (
                self.client.table("places")
                .select(PLACE_FIELDS)
                .eq("id", str(place_id))
                .eq("is_published", True)
                .limit(1)
                .execute()
                .data
            )
            return Place.model_validate(rows[0]) if rows else None


class CategoriesRepository:
    def __init__(self, client: Client):
        self.client = client

    def list(self, limit: int = 100, offset: int = 0):
        with database_errors():
            rows = (
                self.client.table("categories")
                .select("id,slug,name")
                .order("slug")
                .range(offset, offset + limit - 1)
                .execute()
                .data
            )
            return [Category.model_validate(row) for row in rows]
