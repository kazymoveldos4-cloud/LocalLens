"""Official SDK, no hidden retries; durable hard cap shared by list/chat/vision/runtime."""

import asyncio
import sqlite3
from contextlib import asynccontextmanager, closing

import groq
import httpx
from fastapi import HTTPException

# Official Free Plan table checked 2026-12-05. Never implicitly select enterprise models.
TEXT_MODELS = {"openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"}
VISION_MODELS = {"qwen/qwen3.8-27b"}


class GroqBudget:
    def __init__(self, settings):
        self.settings = settings

    def claim(self):
        s = self.settings
        try:
            s.groq_budget_path.parent.mkdir(parents=True, exist_ok=True)
            with closing(sqlite3.connect(s.groq_budget_path, timeout=2)) as c, c:
                c.execute(
                    "create table if not exists budget(id integer primary key,n integer not null)"
                )
                c.execute("begin immediate")
                row = c.execute("select n from budget where id=1").fetchone()
                n = row[0] if row else 0
                if n >= s.groq_request_limit:
                    raise HTTPException(429, "Groq authorized request budget exhausted")
                c.execute("insert or replace into budget values(1,?)", (n + 1,))
        except (sqlite3.Error, OSError):
            raise HTTPException(503, "Groq budget store unavailable") from None

    def used(self):
        p = self.settings.groq_budget_path
        if not p.exists():
            return 0
        with closing(sqlite3.connect(p)) as c:
            return c.execute("select n from budget where id=1").fetchone()[0]


@asynccontextmanager
async def client(settings, *, transport=None):
    if not settings.groq_free_plan_confirmed or not settings.groq_api_key.get_secret_value():
        raise HTTPException(503, "Groq free-plan configuration is missing")
    budget = GroqBudget(settings)

    async def count(request):
        if request.url.host != "api.groq.com" or request.url.path not in {
            "/openai/v1/models",
            "/openai/v1/chat/completions",
        }:
            raise HTTPException(503, "Unsupported Groq operation")
        await asyncio.to_thread(budget.claim)

    async with httpx.AsyncClient(
        timeout=settings.groq_timeout_seconds,
        follow_redirects=False,
        transport=transport,
        event_hooks={"request": [count]},
    ) as http:
        async with groq.AsyncGroq(
            api_key=settings.groq_api_key.get_secret_value(),
            max_retries=0,
            timeout=settings.groq_timeout_seconds,
            http_client=http,
        ) as sdk:
            yield sdk
