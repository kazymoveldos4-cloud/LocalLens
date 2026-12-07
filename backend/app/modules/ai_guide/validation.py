import re

from fastapi import HTTPException
from pydantic import ValidationError

from app.modules.ai_guide.schemas import GuideAnswer


def validate_answer(raw, allowed, payload):
    try:
        result = GuideAnswer.model_validate_json(raw)
    except (ValidationError, ValueError):
        raise HTTPException(502, "AI returned invalid structured data") from None
    ids = [str(i) for i in result.place_ids]
    if result.plan:
        ids += [str(a.place_id) for d in result.plan.days for a in d.activities if a.place_id]
    if not set(ids).issubset(allowed) or len(result.place_ids) != len(set(result.place_ids)):
        raise HTTPException(502, "AI proposed an unverified place identifier")
    # No model-generated URLs, coordinates or credential-shaped strings.
    prose = " ".join(
        [result.answer, *result.general_advice, result.clarification or ""]
        + (
            [
                result.plan.title,
                result.plan.destination,
                result.plan.budget_note,
                result.plan.transport_note,
            ]
            + [a.description for d in result.plan.days for a in d.activities]
            if result.plan
            else []
        )
    )
    if re.search(
        r"https?://|www\.|gsk_[A-Za-z0-9]{20,}|AIza[\w-]{20,}|eyJ[\w-]+\.[\w-]+\."
        r"|[-+]?\d{1,3}\.\d{3,}\s*[,;]\s*[-+]?\d{1,3}\.\d{3,}",
        prose,
        re.I,
    ):
        raise HTTPException(502, "Unsupported AI content")
    if payload.get("requested_days") and (
        not result.plan or len(result.plan.days) != payload["requested_days"]
    ):
        raise HTTPException(502, "AI returned an incorrect trip duration")
    return result
