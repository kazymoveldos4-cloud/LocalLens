import asyncio
from collections import OrderedDict


class ExpiringCache(OrderedDict):
    """Bounded cache with timed physical removal; no background provider requests."""

    def __init__(self, ttl, capacity):
        super().__init__()
        self.ttl, self.capacity = ttl, capacity
        self.timers = {}

    def __setitem__(self, key, value):
        self.pop(key, None)
        super().__setitem__(key, value)
        loop = asyncio.get_running_loop()
        self.timers[key] = loop.call_later(self.ttl, self.pop, key, None)
        while len(self) > self.capacity:
            self.pop(next(iter(self)), None)

    def pop(self, key, default=None):
        handle = self.timers.pop(key, None)
        if handle:
            handle.cancel()
        return super().pop(key, default)

    def popitem(self, last=True):
        key = next(reversed(self)) if last else next(iter(self))
        return key, self.pop(key)
