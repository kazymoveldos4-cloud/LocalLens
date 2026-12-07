from typing import Protocol

from app.modules.events.schemas import EventQuery, EventsResult


class EventsProvider(Protocol):
    async def search(self, query: EventQuery) -> EventsResult: ...
    async def detail(self, external_id: str): ...
