import hashlib
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from math import isfinite

from fastapi import HTTPException


class EventsQuota:
    """Durable per-key budget across processes/restarts. Every outbound attempt is counted."""

    def __init__(self, settings, clock=time.time):
        self.settings, self.clock = settings, clock
        self.lock = threading.Lock()
        # Preserve the pre-existing Ticketmaster scope so upgrade cannot reset its budget.
        credential = settings.ticketmaster_api_key.get_secret_value()
        if settings.events_provider == "seatgeek":
            credential = "seatgeek:" + settings.seatgeek_client_id.get_secret_value()
        self.scope = hashlib.sha256(credential.encode()).hexdigest()

    @contextmanager
    def connection(self):
        c = None
        try:
            path = self.settings.events_quota_path
            path.parent.mkdir(parents=True, exist_ok=True)
            c = sqlite3.connect(path, timeout=2)
            c.execute(
                "create table if not exists calls(scope text,day text,n integer,"
                "last real,blocked real,primary key(scope,day))"
            )
            with c:
                yield c
        except (sqlite3.Error, OSError):
            raise HTTPException(503, "Events quota store unavailable") from None
        finally:
            if c is not None:
                c.close()

    def claim(self):
        now = self.clock()
        day = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
        with self.lock, self.connection() as c:
            c.execute("begin immediate")
            state = c.execute(
                "select max(last),max(blocked) from calls where scope=?", (self.scope,)
            ).fetchone()
            c.execute("delete from calls where day < ? and blocked <= ?", (day, now))
            row = c.execute(
                "select n,last,blocked from calls where scope=? and day=?", (self.scope, day)
            ).fetchone()
            n, last, blocked = row or (0, 0, 0)
            last = max(last, state[0] or 0)
            blocked = max(blocked, state[1] or 0)
            if n >= self.settings.events_daily_budget or now < blocked:
                raise HTTPException(
                    429, "Events request budget reached", headers={"Retry-After": "60"}
                )
            if now - last < 0.51:
                raise HTTPException(
                    429, "Events request pace reached", headers={"Retry-After": "1"}
                )
            c.execute(
                "insert or replace into calls values(?,?,?,?,?)",
                (self.scope, day, n + 1, now, blocked),
            )

    def cooldown(self, value):
        now = self.clock()
        delay = 60
        try:
            seconds = float(value)
            if not isfinite(seconds):
                raise ValueError()
            delay = max(60, min(86400, seconds))
        except (ValueError, TypeError):
            try:
                delay = max(
                    60,
                    min(
                        86400,
                        (parsedate_to_datetime(value) - datetime.now(timezone.utc)).total_seconds(),
                    ),
                )
            except (ValueError, TypeError, OverflowError):
                pass
        day = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
        with self.lock, self.connection() as c:
            c.execute(
                "update calls set blocked=max(blocked,?) where scope=? and day=?",
                (now + delay, self.scope, day),
            )
        return int(delay + 0.999)
