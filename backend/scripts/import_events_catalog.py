"""Offline dry-run by default; SQL export only. Never uses .env or connects to Supabase."""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.modules.events.catalog_import import load, sql


def main():
    p = argparse.ArgumentParser()
    p.add_argument(
        "--input",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data/events.catalog.v1.json",
    )
    p.add_argument("--output", type=Path, help="Write reviewed manual SQL; omission is dry-run")
    p.add_argument(
        "--retire-missing", action="store_true", help="Explicitly unpublish absent curated IDs"
    )
    args = p.parse_args()
    try:
        events = load(args.input)
        now = datetime.now(timezone.utc)
        report = {
            "records": len(events),
            "countries": len({e.country_code for e in events}),
            "future_or_active": sum(e.expires_at > now for e in events),
            "confirmed_price_records": sum(bool(e.prices) for e in events),
            "dry_run": args.output is None,
            "network_calls": 0,
            "database_writes": 0,
        }
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                sql(events, retire_missing=args.retire_missing), encoding="utf-8"
            )
        print(json.dumps(report))
    except (ValueError, OSError) as e:
        print(
            json.dumps(
                {
                    "error_type": type(e).__name__,
                    "error": "Invalid manifest: review dates, evidence, venues and duplicates",
                }
            )
        )
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
