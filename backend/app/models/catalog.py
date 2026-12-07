from datetime import datetime
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.models.base import Name, Record, SourceURL


class Category(Record):
    id: UUID
    slug: str
    name: Name


class Place(Record):
    id: UUID
    name: Name
    country: Name
    city: str | None = None
    description: str = ""
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    source_url: SourceURL
    coordinate_source_url: SourceURL
    category_id: UUID | None = None
    is_hidden_gem: bool = False
    is_public_landmark: bool = False
    culture_tags: list[str] = Field(default_factory=list)
    verified_at: datetime


class Event(Record):
    id: UUID
    name: Name
    country: Name | None
    city: str | None = None
    description: str = ""
    category_id: UUID | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    source_url: SourceURL | None
    verified_at: datetime

    @model_validator(mode="after")
    def chronology(self):
        if self.ends_at and (not self.starts_at or self.ends_at < self.starts_at):
            raise ValueError("End must follow start")
        return self
