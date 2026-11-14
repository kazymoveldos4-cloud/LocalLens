"""No-network diagnostic by default; --live explicitly spends one Gemini request."""

import argparse
import asyncio

from fastapi import HTTPException

from app.core.ai_limits import AILimiter
from app.core.config import Settings
from app.integrations.gemini_client import GeminiClient, Narrative


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Check LocalLens Gemini configuration (never prints key)"
    )
    parser.add_argument(
        "--live", action="store_true", help="Explicitly send one paid/quota-consuming request"
    )
    args = parser.parse_args()
    settings = Settings()
    configured = bool(settings.gemini_api_key.get_secret_value())
    print(f"Provider: Gemini; model: {settings.gemini_model}; configured: {configured}")
    if not args.live:
        print("No network request made. Pass --live only to explicitly test the provider.")
        return 0
    if not configured:
        print("Add GEMINI_API_KEY to backend/.env first.")
        return 2
    try:
        asyncio.run(
            GeminiClient(settings, AILimiter(settings)).generate(
                "local-diagnostic",
                Narrative,
                "Give one general packing tip in Russian. No place claims, URLs or coordinates.",
                {"question": "Как составить список вещей для путешествия?", "catalog": []},
                set(),
            )
        )
    except HTTPException as exc:
        print(f"Gemini check failed ({exc.status_code}): {exc.detail}")
        return 1
    print("Gemini answered; structured response validated. One live request was used.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
