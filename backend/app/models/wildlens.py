"""Reserved metadata only; no image/AI history persistence endpoint at Stage 1."""

from datetime import datetime
from uuid import UUID

from app.models.base import Record


class WildLensSearch(Record):
    id: UUID
    user_id: UUID
    created_at: datetime
    external_processing_consent: bool
