import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.catalog import Place

Confidence = Literal["high", "medium", "low", "unknown"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Hypothesis(Strict):
    name: str = Field(min_length=1, max_length=160)
    country: str = Field(max_length=100)
    region: str = Field(max_length=100)
    reasoning: str = Field(min_length=1, max_length=700)
    category: str = Field(max_length=100)
    keywords: list[str] = Field(max_length=8)
    confidence: Confidence

    @field_validator("keywords")
    @classmethod
    def short_keywords(cls, values):
        if any(not x.strip() or len(x) > 80 for x in values):
            raise ValueError("Invalid keywords")
        return values


class Analysis(Strict):
    confidence: Confidence
    needs_more_info: bool
    privacy_sensitive: bool
    observations: list[str] = Field(max_length=8)
    hypotheses: list[Hypothesis] = Field(max_length=5)
    clarification: str = Field(max_length=600)

    @model_validator(mode="after")
    def safe_prose(self):
        if any(not s.strip() or len(s) > 250 for s in self.observations):
            raise ValueError("Invalid observations")
        prose = self.model_dump_json()
        if re.search(
            r"https?://|www\.|gsk_[A-Za-z0-9]{20,}|AIza[\w-]{20,}|eyJ[\w-]+\.[\w-]+\.|"
            r"[-+]?\d{1,3}\.\d{3,}\s*[,;]\s*[-+]?\d{1,3}\.\d{3,}",
            prose,
            re.I,
        ):
            raise ValueError("Unsupported inferred location or secret")
        if self.privacy_sensitive:
            self.hypotheses = []
            self.observations = []
            self.clarification = ""
            self.confidence = "unknown"
            self.needs_more_info = True
        elif not self.hypotheses:
            self.confidence = "unknown"
            self.needs_more_info = True
        if self.confidence == "unknown":
            self.needs_more_info = True
        return self


class SearchDocument(Strict):
    id: UUID
    created_at: datetime
    status: Literal["completed", "unknown"]
    result: Analysis
    place_ids: list[UUID] = Field(max_length=8)
    places: list[Place] = Field(max_length=8)

    @model_validator(mode="after")
    def consistent_references(self):
        if (
            (self.status == "unknown") != (self.result.confidence == "unknown")
            or len(set(self.place_ids)) != len(self.place_ids)
            or len({p.id for p in self.places}) != len(self.places)
            or {p.id for p in self.places} != set(self.place_ids)
            or any(not p.is_public_landmark for p in self.places)
            or (self.result.confidence == "unknown" and self.places)
        ):
            raise ValueError("Invalid saved catalog association")
        return self


class HistoryItem(Strict):
    id: UUID
    created_at: datetime
    status: Literal["completed", "unknown"]


def provider_schema():
    root = Analysis.model_json_schema()

    def convert(node):
        if "$ref" in node:
            return convert(root["$defs"][node["$ref"].split("/")[-1]])
        result = {k: v for k, v in node.items() if k in {"type", "enum", "required"}}
        if "properties" in node:
            result["properties"] = {k: convert(v) for k, v in node["properties"].items()}
        if "items" in node:
            result["items"] = convert(node["items"])
        return result

    return convert(root)
