import asyncio
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from app.core.auth import AuthenticatedSession, require_session
from app.core.database import public_database
from app.modules.events.catalogue import TopEventsRepository
from app.modules.events.links import image_url
from app.modules.events.providers.catalog import CatalogProvider
from app.modules.events.providers.factory import configured
from app.modules.events.schemas import EventQuery, EventsResult, LiveEvent
from app.modules.wildlens.images import sanitize_image
from app.modules.wildlens.router import cancellable

router = APIRouter(prefix="/top-events", tags=["Top Events Stage 6"])
Session = Annotated[AuthenticatedSession, Depends(require_session)]


@router.get("/status")
def status(request: Request):
    s = request.app.state.settings
    return {
        "provider": s.events_provider,
        "configured": configured(s),
        "live_connection_tested": False,
    }


@router.get("", response_model=EventsResult)
async def search(
    request: Request, response: Response, session: Session, q: Annotated[EventQuery, Query()]
):
    response.headers["Cache-Control"] = "no-store"
    s = request.app.state.settings
    if not configured(s):
        raise HTTPException(503, "Events source is unavailable")
    repo = TopEventsRepository(session.client)
    await run_in_threadpool(repo.ready)
    if s.events_provider == "catalog":
        request.app.state.events.rate(str(session.user_id))
        try:
            async with asyncio.timeout(s.events_timeout_seconds):
                result = await cancellable(request, CatalogProvider(session.client).search(q))
        except TimeoutError:
            raise HTTPException(504, "Catalog search timed out") from None
        rows = result.events
    else:
        result = await cancellable(
            request, request.app.state.events.search(str(session.user_id), q)
        )
        rows = await run_in_threadpool(repo.registered, result.events)
    for e in rows:
        if e.source != "catalog":
            request.app.state.event_details[str(e.id)] = e
    while len(request.app.state.event_details) > 2048:
        request.app.state.event_details.pop(next(iter(request.app.state.event_details)))
    return result.model_copy(update={"events": rows})


@router.get("/saved")
def saved(
    response: Response,
    session: Session,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
):
    response.headers["Cache-Control"] = "no-store"
    return {"events": TopEventsRepository(session.client, session.user_id).saved(limit, offset)}


@router.get("/{key}", response_model=LiveEvent)
def detail(key: UUID, request: Request, response: Response, session: Session):
    from datetime import datetime, timezone

    response.headers["Cache-Control"] = "no-store"
    cached = request.app.state.event_details.get(str(key))
    if cached and cached.source != "catalog" and cached.expires_at > datetime.now(timezone.utc):
        return cached
    row = TopEventsRepository(session.client).get(key)
    if row is None:
        raise HTTPException(404, "Event unavailable")
    return row


@router.get("/{key}/image")
async def picture(key: UUID, request: Request, db=Depends(public_database)):
    # Fixed CDN allowlist and event ID; never a caller-provided URL or generic image proxy.
    s = request.app.state.settings
    if not s.events_live_enabled:
        raise HTTPException(503, "Images unavailable")
    row = request.app.state.event_details.get(str(key))
    if row is None:
        row = await run_in_threadpool(TopEventsRepository(db).get, key)
    from datetime import datetime, timezone

    url = image_url(row.image_url) if row and row.expires_at > datetime.now(timezone.utc) else None
    if not url:
        raise HTTPException(404, "Image unavailable")
    existing = request.app.state.event_images.get(str(key))
    if existing:
        return Response(
            existing, media_type="image/jpeg", headers={"Cache-Control": "private,max-age=300"}
        )
    if request.app.state.event_image_gate.locked():
        raise HTTPException(429, "Event image concurrency reached")
    try:
        async with asyncio.timeout(6), request.app.state.event_image_gate:
            async with httpx.AsyncClient(timeout=5, follow_redirects=False) as client:
                async with client.stream("GET", url) as r:
                    if r.status_code != 200:
                        raise HTTPException(503, "Image unavailable")
                    data = bytearray()
                    async for part in r.aiter_bytes():
                        data.extend(part)
                        if len(data) > 2_000_000:
                            raise HTTPException(413, "Image too large")
                    mime = r.headers.get("content-type", "").split(";")[0]
                    clean = await run_in_threadpool(sanitize_image, bytes(data), mime)
                    request.app.state.event_images[str(key)] = clean
                    # Only in-memory response, no persisted image files or source metadata.
                    return Response(
                        clean,
                        media_type="image/jpeg",
                        headers={"Cache-Control": "private,max-age=300"},
                    )
    except (httpx.HTTPError, TimeoutError):
        raise HTTPException(503, "Image unavailable") from None
