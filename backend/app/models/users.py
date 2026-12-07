from uuid import UUID

from app.models.base import Record


class Profile(Record):
    id: UUID
    display_name: str | None = None
    locale: str = "kk-KZ"
