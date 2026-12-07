"""Standalone offline catalog import preparation. Never reads .env or calls Supabase."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.modules.explore.importer import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
