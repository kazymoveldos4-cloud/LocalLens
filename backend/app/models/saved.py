from datetime import datetime
from typing import Literal
from uuid import UUID

from app.models.base import Input, Record
from app.models.catalog import Event, Place


class SavedCreate(Input):
    type: Literal["place", "event"]
    item_id: UUID


class SavedPlace(Record):
    id: UUID
    place_id: UUID | None = None
    created_at: datetime
    place: Place | None = None


class SavedEvent(Record):
    id: UUID
    event_id: UUID | None = None
    created_at: datetime
    event: Event | None = None


class SavedCreated(Record):
    id: UUID
    type: Literal["place", "event"]
    item_id: UUID
    created_at: datetime
