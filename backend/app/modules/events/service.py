import asyncio
import time
from collections import deque

from fastapi import HTTPException

from app.modules.events.cache import ExpiringCache
from app.modules.events.schemas import EventQuery


class EventsService:
    def __init__(self, settings, provider, clock=time.monotonic):
        self.settings, self.provider, self.clock = settings, provider, clock
        self.cache = ExpiringCache(settings.events_cache_ttl_seconds, 128)
        self.locks = {}
        self.gate = asyncio.Semaphore(2)
        self.users = {}

    def rate(self, owner):
        now = self.clock()
        self.users = {k: v for k, v in self.users.items() if v and now - v[-1] < 60}
        calls = self.users.setdefault(owner, deque())
        while calls and now - calls[0] >= 60:
            calls.popleft()
        if len(calls) >= 30 or len(self.users) > 1024:
            raise HTTPException(429, "Events search rate reached")
        calls.append(now)

    async def search(self, owner, q: EventQuery):
        try:
            async with asyncio.timeout(self.settings.events_timeout_seconds):
                return await self._search(owner, q)
        except TimeoutError:
            raise HTTPException(504, "Events search timed out") from None

    async def _search(self, owner, q: EventQuery):
        if self.settings.events_provider == "seatgeek" and (
            q.currency or q.max_price is not None or q.free_only
        ):
            raise HTTPException(422, "Public Catalog does not provide ticket prices")
        self.rate(owner)
        key = q.model_dump_json(exclude={"refresh", "currency", "max_price", "free_only"})
        started = self.clock()
        if key not in self.locks and len(self.locks) >= 32:
            raise HTTPException(429, "Too many pending searches")
        lock = self.locks.setdefault(key, asyncio.Lock())
        try:
            async with lock:
                cached = self.cache.get(key)
                # Coalesce simultaneous refreshes; require at least 5 seconds between refreshes.
                reusable = (
                    cached and self.clock() - cached[0] < self.settings.events_cache_ttl_seconds
                )
                if reusable and (
                    not q.refresh or cached[0] >= started or self.clock() - cached[0] < 5
                ):
                    result = cached[1].model_copy(deep=True, update={"cached": True})
                    self.cache.move_to_end(key)
                else:
                    async with self.gate:
                        result = await self.provider.search(q)
                    self.cache[key] = (self.clock(), result.model_copy(deep=True))
                    while len(self.cache) > 128:
                        self.cache.popitem(last=False)
                rows = result.events
                if q.category:
                    rows = [e for e in rows if e.category == q.category]
                if q.free_only:
                    rows = [e for e in rows if e.free_confirmed]
                if q.currency or q.max_price is not None:
                    rows = [
                        e
                        for e in rows
                        if any(
                            p.currency == q.currency
                            and (
                                q.max_price is None
                                or (p.maximum is not None and p.maximum <= q.max_price)
                            )
                            for p in e.prices
                        )
                    ]
                return result.model_copy(
                    update={
                        "events": rows,
                        "filtered_on_page": bool(
                            q.category or q.currency or q.max_price is not None or q.free_only
                        ),
                    }
                )
        finally:
            # Retain locks while waiters exist, to prevent a second lock for the same query.
            if not lock.locked() and not getattr(lock, "_waiters", None):
                self.locks.pop(key, None)
