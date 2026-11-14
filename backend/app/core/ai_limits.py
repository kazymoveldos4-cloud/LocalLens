"""Single-process rolling quotas for the local desktop server (one worker only)."""

from collections import deque
from contextlib import contextmanager
from math import ceil
from threading import Lock
from time import monotonic

from fastapi import HTTPException

from app.core.config import Settings


class AILimiter:
    def __init__(self, settings: Settings, clock=monotonic):
        self.settings = settings
        self.clock = clock
        self.lock = Lock()
        self.users: dict[str, deque[float]] = {}
        self.global_calls: deque[float] = deque()
        self.active = 0

    @contextmanager
    def reserve(self, user_id: str):
        with self.lock:
            now = self.clock()
            for key in list(self.users):
                events = self.users[key]
                while events and events[0] <= now - 86400:
                    events.popleft()
                if not events:
                    del self.users[key]
            while self.global_calls and self.global_calls[0] <= now - 86400:
                self.global_calls.popleft()
            if user_id not in self.users and len(self.users) >= 1024:
                self.deny(60)
            events = self.users.get(user_id, deque())
            for calls, maximum, window in (
                (events, self.settings.ai_requests_per_minute, 60),
                (events, self.settings.ai_requests_per_day, 86400),
                (self.global_calls, self.settings.ai_global_requests_per_minute, 60),
                (self.global_calls, self.settings.ai_global_requests_per_day, 86400),
            ):
                recent = [stamp for stamp in calls if stamp > now - window]
                if len(recent) >= maximum:
                    self.deny(ceil(recent[0] + window - now))
            if self.active >= self.settings.ai_max_concurrent_requests:
                self.deny(1)
            events.append(now)
            self.users[user_id] = events
            self.global_calls.append(now)
            self.active += 1
        try:
            yield
        finally:
            with self.lock:
                self.active -= 1

    @staticmethod
    def deny(seconds: int):
        raise HTTPException(
            429,
            "AI request limit reached",
            headers={
                "Retry-After": str(max(1, seconds)),
            },
        )
