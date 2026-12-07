import asyncio
import json
from contextlib import aclosing
from typing import Annotated
from uuid import UUID

import anyio
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.core.auth import AuthenticatedSession, require_session
from app.integrations.ai_dispatch import configured
from app.modules.ai_guide.conversations import Conversations
from app.modules.ai_guide.retrieval import retrieve
from app.modules.ai_guide.schemas import ConversationTitle, MessageInput

router = APIRouter(prefix="/ai-guide", tags=["AI Guide Stage 4"])
Session = Annotated[AuthenticatedSession, Depends(require_session)]


async def prepare(request, session, data):
    if not configured(request.app.state.settings):
        raise HTTPException(503, "AI service is not configured")
    store = Conversations(session)
    owner = str(session.user_id)
    key, history, claim = await run_in_threadpool(store.begin, data)
    try:
        rows, catalog = await run_in_threadpool(retrieve, session.client, data, history)
        payload = {
            "message": data.message,
            "history": history,
            "catalog": catalog,
            "interests": data.filters.interests,
            "requested_days": data.plan_days,
        }
        return owner, key, rows, payload, store, claim
    except BaseException:
        await release(store, key, claim)
        raise


async def events(request, session, data, prepared):
    owner, key, rows, payload, store, claim = prepared
    result = None
    try:
        yield {"event": "conversation", "id": key}
        async with aclosing(
            request.app.state.guide_gemini.stream(owner, payload, {str(p.id) for p in rows})
        ) as source:
            async for event in source:
                if event["event"] != "answer":
                    yield event
                    continue
                answer = event["result"]
                used = set(answer.place_ids)
                if answer.plan:
                    used.update(
                        a.place_id for d in answer.plan.days for a in d.activities if a.place_id
                    )
                result = {
                    **answer.model_dump(mode="json"),
                    "conversation_id": key,
                    "places": [p.model_dump(mode="json") for p in rows if p.id in used],
                    "general_advice_verified": False,
                }
                if await request.is_disconnected():
                    raise asyncio.CancelledError()
                await run_in_threadpool(store.finish, key, data, result, claim)
                yield {"event": "complete", "result": result}
    finally:
        await release(store, key, claim)


async def release(store, key, claim):
    # Cancellation must not abandon cleanup. A failed network cleanup expires in 120s.
    with anyio.CancelScope(shield=True):
        try:
            await run_in_threadpool(store.release, key, claim)
        except HTTPException:
            pass


@router.post("/messages")
async def message(data: MessageInput, request: Request, response: Response, session: Session):
    prepared = await prepare(request, session, data)
    response.headers["Cache-Control"] = "no-store"
    async with aclosing(events(request, session, data, prepared)) as source:
        async for event in source:
            if event["event"] == "complete":
                result = event["result"]
    return result


@router.post("/plans")
async def plan(data: MessageInput, request: Request, response: Response, session: Session):
    if data.plan_days is None:
        raise HTTPException(422, "plan_days is required")
    return await message(data, request, response, session)


@router.post("/stream")
async def stream(data: MessageInput, request: Request, session: Session):
    prepared = await prepare(request, session, data)

    async def body():
        try:
            async with aclosing(events(request, session, data, prepared)) as source:
                async for event in source:
                    yield json.dumps(event, ensure_ascii=False) + "\n"
        except HTTPException as exc:
            yield (
                json.dumps(
                    {
                        "event": "error",
                        "status": exc.status_code,
                        "retry_after": (exc.headers or {}).get("Retry-After"),
                    }
                )
                + "\n"
            )

    return StreamingResponse(
        body(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/conversations")
def conversations(request: Request, response: Response, session: Session):
    response.headers["Cache-Control"] = "no-store"
    return {
        "storage": "supabase",
        "conversations": Conversations(session).listing(),
    }


@router.get("/conversations/{key}")
def conversation(key: UUID, request: Request, response: Response, session: Session):
    response.headers["Cache-Control"] = "no-store"
    return Conversations(session).document(key)


@router.put("/conversations/{key}", status_code=204)
def rename(key: UUID, data: ConversationTitle, request: Request, session: Session):
    Conversations(session).rename(key, data.title)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.delete("/conversations/{key}", status_code=204)
def delete(key: UUID, request: Request, session: Session):
    Conversations(session).delete(key)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
