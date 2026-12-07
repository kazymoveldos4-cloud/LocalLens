"""Explicit administrative fetch -> reviewable SQL; never auto-applies to Supabase."""

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import Settings
from app.modules.events.ingestion import import_sql
from app.modules.events.providers.factory import make_provider
from app.modules.events.quota import EventsQuota
from app.modules.events.schemas import EventQuery
from app.modules.events.service import EventsService


async def main():
    p = argparse.ArgumentParser()
    p.add_argument("--query", default="{}", help="EventQuery JSON")
    p.add_argument("--output", type=Path, default=Path(".tools/events-import.sql"))
    p.add_argument("--fetch", action="store_true", help="Requires separately approved budget")
    p.add_argument("--max-requests", type=int, default=0)
    args = p.parse_args()
    q = EventQuery.model_validate_json(args.query)
    if not args.fetch:
        print("DRY RUN: query validated; no provider or database calls.")
        return
    if not 1 <= args.max_requests <= 10:
        p.error("Explicit --max-requests 1..10 is required")
    s = Settings()
    if s.events_provider == "catalog":
        p.error("Use import_events_catalog.py for the offline curated catalog")
    if s.events_provider == "seatgeek":
        p.error("SeatGeek bulk export is disabled pending explicit storage permission")
    quota = EventsQuota(s)

    class Budget:
        used = 0

        def claim(self):
            if self.used >= args.max_requests:
                raise RuntimeError("Explicit request budget exhausted")
            quota.claim()
            self.used += 1

        def cooldown(self, value):
            quota.cooldown(value)

    budget = Budget()
    try:
        result = await EventsService(s, make_provider(s, budget)).search("admin-export", q)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(import_sql(result.events), encoding="utf-8")
        print(f"Prepared {len(result.events)} events, requests={budget.used}. SQL not applied.")
    except Exception as exc:
        # Never echo request URLs/API keys or provider bodies.
        print(f"Import unavailable; type={type(exc).__name__}, requests={budget.used}")
        raise SystemExit(1) from None


if __name__ == "__main__":
    asyncio.run(main())
