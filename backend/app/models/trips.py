from datetime import date, datetime
from uuid import UUID

from pydantic import Field, model_validator

from app.models.base import Input, Record


class StopInput(Input):
    place_id: UUID


class EventStopInput(Input):
    event_id: UUID


class DayInput(Input):
    stops: list[StopInput] = Field(default_factory=list, max_length=50)
    event_stops: list[EventStopInput] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def unique_places(self):
        if len(self.stops) + len(self.event_stops) > 50 or len(
            {s.event_id for s in self.event_stops}
        ) != len(self.event_stops):
            raise ValueError("Invalid event stops")
        if len({s.place_id for s in self.stops}) != len(self.stops):
            raise ValueError("A place may occur once per day")
        return self


class TripCreate(Input):
    title: str = Field(min_length=1, max_length=80)
    days: list[DayInput] = Field(min_length=1, max_length=14)
    destination_country: str | None = Field(default=None, min_length=1, max_length=100)
    destination_city: str | None = Field(default=None, min_length=1, max_length=200)
    start_date: date | None = Field(default=None, ge=date(2000, 1, 1), le=date(2100, 12, 31))
    end_date: date | None = Field(default=None, ge=date(2000, 1, 1), le=date(2100, 12, 31))

    @model_validator(mode="after")
    def not_empty(self):
        if not any(day.stops or day.event_stops for day in self.days):
            raise ValueError("At least one stop is required")
        if bool(self.start_date) != bool(self.end_date):
            raise ValueError("Provide both trip dates")
        if self.start_date and self.end_date:
            if (self.end_date - self.start_date).days + 1 < len(self.days):
                raise ValueError("Trip dates must cover all planned days")
        return self


class TripUpdate(TripCreate):
    expected_version: int = Field(ge=1)


class TripStop(Record):
    id: UUID
    position: int = Field(ge=1, le=50)
    place_id: UUID


class TripEventStop(Record):
    id: UUID
    position: int = Field(ge=1, le=50)
    event_id: UUID


class TripDay(Record):
    id: UUID
    day_number: int = Field(ge=1, le=14)
    stops: list[TripStop]
    event_stops: list[TripEventStop] = Field(default_factory=list)


class Trip(Record):
    id: UUID
    title: str
    created_at: datetime
    days: list[TripDay]
    destination_country: str | None = None
    destination_city: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    version: int = 1
