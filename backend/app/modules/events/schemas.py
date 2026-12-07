from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.models.base import Input

Category = Literal["concerts", "festivals", "sports", "exhibitions", "theatre", "culture", "other"]


class Price(Input):
    minimum: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    maximum: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")

    @model_validator(mode="after")
    def ordered(self):
        if self.minimum is not None and self.maximum is not None and self.maximum < self.minimum:
            raise ValueError("Invalid price range")
        return self


class CatalogEvidence(Input):
    event_url: str = Field(max_length=2048)
    coordinate_source_url: str = Field(max_length=2048)
    checked_at: AwareDatetime
    coordinate_precision: Literal["venue_complex"] = "venue_complex"
    price_source_url: str | None = Field(default=None, max_length=2048)
    price_note: str | None = Field(default=None, max_length=500)
    schedule_note: str = Field(max_length=500)


class LiveEvent(Input):
    id: UUID
    source: Literal["catalog", "ticketmaster", "seatgeek"] = "ticketmaster"
    external_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,100}$")
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    category: Category
    country: str | None = Field(default=None, max_length=100)
    country_code: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    city: str | None = Field(default=None, max_length=200)
    venue: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=500)
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    local_date: date | None = None
    local_time: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    timezone: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    image_url: str | None = None
    ticket_url: str | None = None
    prices: list[Price] = Field(default_factory=list, max_length=8)
    free_confirmed: bool = False
    status: Literal["onsale", "offsale", "cancelled", "postponed", "rescheduled", "unknown"]
    phase: Literal["upcoming", "ongoing", "ended", "started", "unknown"]
    updated_at: AwareDatetime
    expires_at: AwareDatetime
    catalogued: bool = False
    local_end_date: date | None = None
    evidence: CatalogEvidence | None = None

    @model_validator(mode="after")
    def consistent(self):
        from app.modules.events.links import image_url, ticket_url

        if self.source == "catalog":
            if self.local_date is None or self.local_end_date is None or self.latitude is None:
                raise ValueError("Catalog dates and public venue coordinates required")
            if not self.evidence or self.ticket_url != self.evidence.event_url:
                raise ValueError("Catalog evidence required")
            if self.prices and not self.evidence.price_source_url:
                raise ValueError("Price evidence required")
            if self.free_confirmed and (
                not self.evidence.price_source_url
                or not self.prices
                or any(p.minimum != 0 or p.maximum != 0 for p in self.prices)
            ):
                raise ValueError("Free admission evidence required")
            if self.local_end_date and self.local_date and self.local_end_date < self.local_date:
                raise ValueError("Invalid catalog date interval")
        if self.source == "seatgeek" and (self.prices or self.free_confirmed):
            raise ValueError("Public Catalog has no ticket prices")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Coordinate pair required")
        if self.ticket_url and ticket_url(self.ticket_url) != self.ticket_url:
            raise ValueError("Untrusted ticket URL")
        if self.image_url and image_url(self.image_url) != self.image_url:
            raise ValueError("Untrusted image URL")
        if self.ends_at and self.starts_at and self.ends_at < self.starts_at:
            raise ValueError("Invalid event dates")
        if self.expires_at <= self.updated_at:
            raise ValueError("Invalid freshness")
        return self


class EventQuery(Input):
    q: str = Field(default="", max_length=120)
    country: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    city: str = Field(default="", max_length=100)
    start: date | None = Field(default=None, ge=date(2000, 1, 1), le=date(2100, 12, 31))
    end: date | None = Field(default=None, ge=date(2000, 1, 1), le=date(2100, 12, 31))
    category: Category | None = None
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    max_price: Decimal | None = Field(default=None, ge=0, le=1000000)
    free_only: bool = False
    sort: Literal["date", "relevance"] = "date"
    page: int = Field(default=0, ge=0, le=999)
    size: int = Field(default=12, ge=1, le=20)
    refresh: bool = False

    @model_validator(mode="after")
    def limits(self):
        if self.start and self.end and self.end < self.start:
            raise ValueError("Invalid date interval")
        if self.max_price is not None and not self.currency:
            raise ValueError("Currency required for price filter")
        if self.size * self.page >= 1000:
            raise ValueError("Provider pagination limit")
        return self


class EventsResult(Input):
    events: list[LiveEvent]
    page: int
    total_pages: int
    provider_total: int
    cached: bool
    filtered_on_page: bool
    fetched_at: datetime
