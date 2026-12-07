"""No network discovery: only explicitly configured models, one shared attempt budget."""

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from math import ceil, isfinite


def candidates(settings):
    return tuple(dict.fromkeys([settings.gemini_model, *settings.gemini_fallback_models]))


def retry_after_seconds(error):
    headers = getattr(getattr(error, "response", None), "headers", {}) or {}
    value = headers.get("Retry-After") or headers.get("retry-after")
    if not value:
        return None
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        try:
            date = parsedate_to_datetime(value)
            if date.tzinfo is None:
                date = date.replace(tzinfo=timezone.utc)
            seconds = (date - datetime.now(timezone.utc)).total_seconds()
        except (TypeError, ValueError, OverflowError):
            return None
    return max(0.0, seconds) if isfinite(seconds) else None


def retry_delay(settings, attempt, error, has_next):
    code = error.code
    if code not in {429, 503, 504, 404, 410}:
        return None
    if code in {404, 410} and not has_next:
        return None
    retry_after = retry_after_seconds(error)
    # Without another model or a short explicit delay, fail fast on unknown quota exhaustion.
    if code == 429 and not has_next and retry_after is None:
        return None
    if retry_after is not None and retry_after > settings.gemini_backoff_max_seconds:
        return None  # Never truncate a provider's requested cooldown and hammer it early.
    delay = min(
        settings.gemini_backoff_max_seconds, settings.gemini_backoff_initial_seconds * 2**attempt
    )
    return max(delay, retry_after or 0.0)


def retry_after_header(error):
    seconds = retry_after_seconds(error)
    return str(max(1, ceil(60 if seconds is None else seconds)))
