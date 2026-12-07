import asyncio
import base64
import binascii
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from app.core.auth import AuthenticatedSession, require_session
from app.integrations.ai_dispatch import configured
from app.modules.wildlens.image_processing import prepare_image
from app.modules.wildlens.repository import WildLensRepository
from app.modules.wildlens.schemas import SearchDocument

router = APIRouter(prefix="/wildlens", tags=["WildLens Stage 5"])
Session = Annotated[AuthenticatedSession, Depends(require_session)]


class ManualSearch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    hint: str = Field(min_length=2, max_length=500)


@router.get("/status")
def status(request: Request):
    s = request.app.state.settings
    return {
        "configured": configured(s, vision=True),
        "live_connection_tested": False,
    }


async def cancellable(request, operation):
    task = asyncio.create_task(operation)

    async def disconnected():
        while not await request.is_disconnected():
            await asyncio.sleep(0.1)

    watcher = asyncio.create_task(disconnected())
    try:
        done, _ = await asyncio.wait([task, watcher], return_when=asyncio.FIRST_COMPLETED)
        if watcher in done:
            task.cancel()
            raise asyncio.CancelledError()
        return await task
    finally:
        task.cancel()
        watcher.cancel()
        await asyncio.gather(task, watcher, return_exceptions=True)


@router.post("/searches", response_model=SearchDocument, status_code=201)
async def analyze(request: Request, response: Response, session: Session):
    response.headers["Cache-Control"] = "no-store"
    if request.headers.get("x-ai-consent") != "true":
        raise HTTPException(422, "Explicit image processing consent required")
    mime = request.headers.get("content-type", "").split(";", 1)[0].lower().strip()
    if mime not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Unsupported image type")
    encoded = request.headers.get("x-wildlens-hint", "")
    if len(encoded) > 2680:
        raise HTTPException(422, "Hint too long")
    try:
        hint = base64.b64decode(encoded, validate=True).decode("utf-8") if encoded else ""
        if len(hint) > 500 or any(ord(c) < 32 and c not in "\n\t" for c in hint):
            raise ValueError()
    except (binascii.Error, UnicodeError, ValueError):
        raise HTTPException(422, "Invalid hint") from None
    image = await run_in_threadpool(prepare_image, await request.body(), mime)
    s = request.app.state.settings
    if not configured(s, vision=True):
        raise HTTPException(503, "WildLens model is not configured")
    repo = WildLensRepository(session)
    await run_in_threadpool(repo.ready)  # Fail before consuming AI quota if migration is missing.
    result = await cancellable(
        request, request.app.state.wildlens.analyze(str(session.user_id), image, hint)
    )
    if await request.is_disconnected():
        raise asyncio.CancelledError()
    rows = await run_in_threadpool(repo.catalog)
    ids = await run_in_threadpool(repo.match, result, rows)
    if await request.is_disconnected():
        raise asyncio.CancelledError()
    return await run_in_threadpool(repo.save, result, ids)


@router.post("/catalog-search")
def manual(data: ManualSearch, response: Response, session: Session):
    response.headers["Cache-Control"] = "no-store"
    return {
        "mode": "manual_catalog_search",
        "places": WildLensRepository(session).manual(data.hint),
    }


@router.get("/searches")
def history(
    response: Response,
    session: Session,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
):
    response.headers["Cache-Control"] = "no-store"
    return {"searches": WildLensRepository(session).history(limit, offset)}


@router.get("/searches/{key}", response_model=SearchDocument)
def get(key: UUID, response: Response, session: Session):
    response.headers["Cache-Control"] = "no-store"
    return WildLensRepository(session).get(key)


@router.delete("/searches/{key}", status_code=204)
def delete(key: UUID, session: Session):
    WildLensRepository(session).delete(key)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
