from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from starlette.concurrency import run_in_threadpool

from app.core.auth import AuthenticatedSession, require_session
from app.integrations.ai_dispatch import configured
from app.integrations.gemini_client import Narrative, VisualResult
from app.modules.ai_guide.recommendations import rank_places
from app.modules.explore.catalog import BY_ID, PLACES, model_catalog
from app.modules.route_planner.algorithm import plan_route
from app.modules.wildlens.images import sanitize_image

router = APIRouter(tags=["AI"])
Session = Annotated[AuthenticatedSession, Depends(require_session)]
NOTICE = "AI-текст может содержать ошибки. Места и ссылки взяты из серверного каталога."


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Question(Input):
    question: str = Field(min_length=3, max_length=2000)
    external_processing_consent: Literal[True]


class Recommendations(Input):
    interests: list[Literal["culture", "history", "architecture", "outdoors"]] = Field(
        min_length=1, max_length=4
    )
    preferences: str = Field(default="", max_length=500)
    limit: int = Field(default=3, ge=1, le=8)
    personalize: bool = True
    external_processing_consent: bool = False

    @model_validator(mode="after")
    def consent(self):
        if self.personalize and not self.external_processing_consent:
            raise ValueError("Explicit external processing consent is required")
        return self


class RouteInput(Input):
    place_ids: list[str] = Field(min_length=2, max_length=8)
    explain: bool = True
    external_processing_consent: bool = False

    @field_validator("place_ids")
    @classmethod
    def catalog_only(cls, value: list[str]):
        if len(set(value)) != len(value) or not set(value).issubset(BY_ID):
            raise ValueError("Use unique IDs from /api/catalog/places")
        return value

    @model_validator(mode="after")
    def consent(self):
        if self.explain and not self.external_processing_consent:
            raise ValueError("Explicit external processing consent is required")
        return self


def no_cache(response: Response):
    response.headers["Cache-Control"] = "no-store"


@router.get("/catalog/places")
def places():
    return {
        "places": PLACES,
        "source": "curated_snapshot",
        "storage": "in_code",
        "scope": "Small curated public-landmark catalog, not global search",
    }


@router.get("/ai/status")
def status(request: Request):
    settings = request.app.state.settings
    return {
        "provider": settings.ai_provider,
        "model": settings.groq_model if settings.ai_provider == "groq" else settings.gemini_model,
        "configured": configured(settings),
        "live_connection_tested": False,
    }


@router.post("/ai-guide/ask")
async def ask(data: Question, request: Request, response: Response, session: Session):
    no_cache(response)
    result = await request.app.state.gemini.generate(
        str(session.user_id),
        Narrative,
        "Answer the travel question. For missing factual evidence, explicitly abstain.",
        {"question": data.question, "catalog": model_catalog()},
        set(BY_ID),
    )
    return {
        "answer": (
            "В проверенном каталоге недостаточно данных для ответа на этот вопрос."
            if result.insufficient_evidence
            else result.text
        ),
        "places": [] if result.insufficient_evidence else [BY_ID[key] for key in result.place_ids],
        "insufficient_evidence": result.insufficient_evidence,
        "notice": NOTICE,
    }


@router.post("/recommendations")
async def recommendations(
    data: Recommendations,
    request: Request,
    response: Response,
    session: Session,
):
    no_cache(response)
    ranked = rank_places(data.interests, data.limit)
    text, warning = None, None
    if data.personalize:
        try:
            result = await request.app.state.gemini.generate(
                str(session.user_id),
                Narrative,
                "Personalize the Python-selected options. Do not change the selection/scores.",
                {
                    "interests": data.interests,
                    "preferences": data.preferences,
                    "selected": [
                        item.model_dump(
                            exclude={"latitude", "longitude", "source_url", "coordinate_source_url"}
                        )
                        for item, _ in ranked
                    ],
                },
                {place.id for place, _ in ranked},
            )
            if not result.insufficient_evidence:
                text = result.text
        except HTTPException as exc:
            # Deterministic recommendations remain usable if Gemini is unavailable.
            warning = {
                "status": exc.status_code,
                "detail": exc.detail,
                "retry_after": (exc.headers or {}).get("Retry-After"),
            }
    return {
        "items": [{"place": place, "score": round(score, 3)} for place, score in ranked],
        "personalization": text,
        "ai_warning": warning,
        "notice": NOTICE,
    }


@router.post("/route-planner/plan")
async def route_plan(data: RouteInput, request: Request, response: Response, session: Session):
    no_cache(response)
    ordered, total = plan_route([BY_ID[key] for key in data.place_ids])
    text, warning = None, None
    if data.explain:
        try:
            result = await request.app.state.gemini.generate(
                str(session.user_id),
                Narrative,
                "Explain the already-computed order qualitatively. Never change it. "
                "This is a straight-line heuristic, NOT a drivable route, road distance or ETA.",
                {
                    "ordered_stops": [{"id": p.id, "name": p.name} for p in ordered],
                    "distance_kind": "great_circle_km",
                    "total_distance_km": total,
                },
                {place.id for place in ordered},
            )
            if not result.insufficient_evidence:
                text = result.text
        except HTTPException as exc:
            warning = {
                "status": exc.status_code,
                "detail": exc.detail,
                "retry_after": (exc.headers or {}).get("Retry-After"),
            }
    return {
        "stops": ordered,
        "total_distance_km": total,
        "distance_kind": "great_circle",
        "algorithm": "nearest_neighbor_fixed_start",
        "is_driving_route": False,
        "explanation": text,
        "ai_warning": warning,
        "notice": "Расстояние по прямой между опорными точками, не дорожная навигация.",
    }


@router.post("/wildlens/analyze")
async def wildlens(request: Request, response: Response, session: Session):
    no_cache(response)
    if request.headers.get("x-ai-consent") != "true":
        raise HTTPException(422, "X-AI-Consent: true is required to send the image to Google")
    mime = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if mime not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Send raw JPEG, PNG or WebP bytes, not multipart or a URL")
    image = await run_in_threadpool(sanitize_image, await request.body(), mime)
    result = await request.app.state.gemini.generate(
        str(session.user_id),
        VisualResult,
        "Only consider the catalog. No residential/person/sensitive geolocation. "
        "Return empty matches if uncertain or private. Never infer coordinates from the image.",
        {"catalog": model_catalog()},
        set(BY_ID),
        image=image,
    )
    unknown = result.privacy_sensitive or result.insufficient_evidence or not result.matches
    return {
        "identified": not unknown,
        "privacy_sensitive": result.privacy_sensitive,
        "matches": []
        if unknown
        else [
            {"place": BY_ID[item.place_id], "confidence": item.confidence, "visual_cues": item.cues}
            for item in result.matches
        ],
        "notice": "Это возможное совпадение с публичным объектом, не установленная геопозиция. "
        "За пределами каталога местоположение не определяется.",
    }
