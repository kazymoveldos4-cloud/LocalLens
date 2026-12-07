from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.catalog import Place


class Strict(BaseModel):
    @model_validator(mode="after")
    def reject_credentials(self):
        import json
        import re

        if re.search(
            r"gsk_[A-Za-z0-9]{20,}|AIza[\w-]{20,}|sb_(?:secret|publishable)_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+",
            json.dumps(self.model_dump(mode="json")),
        ):
            raise ValueError("Remove credentials")
        return self

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Filters(Strict):
    country: str | None = Field(default=None, min_length=1, max_length=100)
    city: str | None = Field(default=None, min_length=1, max_length=200)
    category_id: UUID | None = None
    hidden_gem: bool | None = None
    interests: list[str] = Field(default_factory=list, max_length=6)

    @field_validator("interests")
    @classmethod
    def interests_bounded(cls, values):
        if any(not v.strip() or len(v) > 60 for v in values):
            raise ValueError("Invalid interests")
        return values


class MessageInput(Strict):
    message: str = Field(min_length=3, max_length=2000)
    external_processing_consent: Literal[True]
    conversation_id: UUID | None = None
    filters: Filters = Field(default_factory=Filters)
    plan_days: int | None = Field(default=None, ge=1, le=14)
    regenerate: bool = False

    @field_validator("message")
    @classmethod
    def no_credentials(cls, value):
        import re

        if re.search(
            r"gsk_[A-Za-z0-9]{20,}|AIza[\w-]{20,}|sb_(?:secret|publishable)_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+"
            r"|(?:password|пароль|құпиясөз)\s*[:=]",
            value,
            re.I,
        ):
            raise ValueError("Remove credentials before sending")
        return value


class Activity(Strict):
    period: Literal["morning", "afternoon", "evening"]
    description: str = Field(min_length=1, max_length=600)
    place_id: UUID | None = None


class PlanDay(Strict):
    activities: list[Activity] = Field(min_length=1, max_length=6)


class TravelPlan(Strict):
    title: str = Field(min_length=1, max_length=200)
    destination: str = Field(min_length=1, max_length=200)
    budget_note: str = Field(min_length=1, max_length=600)
    transport_note: str = Field(min_length=1, max_length=600)
    days: list[PlanDay] = Field(min_length=1, max_length=14)


class GuideAnswer(Strict):
    answer: str = Field(min_length=1, max_length=12000)
    place_ids: list[UUID] = Field(default_factory=list, max_length=8)
    general_advice: list[str] = Field(default_factory=list, max_length=8)
    clarification: str | None = Field(default=None, max_length=600)
    plan: TravelPlan | None = None

    @field_validator("general_advice")
    @classmethod
    def advice_bounded(cls, values):
        if any(not v or len(v) > 1200 for v in values):
            raise ValueError("Advice too long")
        return values


class ConversationTitle(Strict):
    title: str = Field(min_length=1, max_length=100)


def provider_schema():
    """Structural Gemini Schema avoids decoder state explosion; enforce all bounds in Pydantic."""
    root = GuideAnswer.model_json_schema()

    def convert(node):
        if "$ref" in node:
            return convert(root["$defs"][node["$ref"].split("/")[-1]])
        if "anyOf" in node:
            options = [n for n in node["anyOf"] if n.get("type") != "null"]
            result = convert(options[0])
            result["nullable"] = True
            return result
        result = {k: v for k, v in node.items() if k in {"type", "enum", "required"}}
        if "properties" in node:
            result["properties"] = {k: convert(v) for k, v in node["properties"].items()}
        if "items" in node:
            result["items"] = convert(node["items"])
        return result

    return convert(root)


class StoredAnswer(GuideAnswer):
    conversation_id: UUID
    places: list[Place] = Field(max_length=8)
    general_advice_verified: Literal[False]

    @model_validator(mode="after")
    def catalog_references(self):
        allowed = {p.id for p in self.places}
        used = set(self.place_ids)
        if self.plan:
            used.update(a.place_id for d in self.plan.days for a in d.activities if a.place_id)
        if not used.issubset(allowed) or len(allowed) != len(self.places):
            raise ValueError("Invalid saved catalog references")
        return self
