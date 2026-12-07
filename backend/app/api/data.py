from typing import Annotated
from unicodedata import normalize
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AfterValidator, AwareDatetime, BaseModel
from supabase import Client

from app.core.auth import AuthenticatedSession, require_session
from app.core.database import database_errors, public_database
from app.models.catalog import Category, Event, Place
from app.models.saved import SavedCreate, SavedCreated, SavedEvent, SavedPlace
from app.models.trips import Trip, TripCreate, TripUpdate
from app.modules.events.repository import EventsRepository
from app.modules.explore.repository import CategoriesRepository, PlacesRepository
from app.modules.route_planner.repository import TripsRepository
from app.modules.saved.repository import SavedRepository
from app.modules.users.repository import ProfilesRepository

router = APIRouter(tags=["Data"])
Public = Annotated[Client, Depends(public_database)]
Session = Annotated[AuthenticatedSession, Depends(require_session)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=10000)]
Country = Annotated[str | None, Query(min_length=1, max_length=100)]


def safe_search(value: str) -> str:
    value = " ".join(normalize("NFKC", value).split())
    if any(not (c.isalnum() or c.isspace() or c in "-'’") for c in value):
        raise ValueError("Search supports letters, numbers, spaces, hyphens and apostrophes")
    return value


Search = Annotated[
    str | None,
    Query(max_length=100),
    AfterValidator(lambda value: safe_search(value) if value is not None else None),
]


class PlacesPage(BaseModel):
    places: list[Place]
    limit: int
    offset: int
    source: str = "supabase"


class EventsPage(BaseModel):
    events: list[Event]
    limit: int
    offset: int
    source: str = "supabase"


class TripsPage(BaseModel):
    trips: list[Trip]
    limit: int
    offset: int


class SavedPage(BaseModel):
    places: list[SavedPlace]
    events: list[SavedEvent]
    limit: int
    offset: int


@router.get("/places", response_model=PlacesPage)
def places(
    db: Public,
    limit: Limit = 20,
    offset: Offset = 0,
    country: Country = None,
    category_id: UUID | None = None,
    hidden_gem: bool | None = None,
    q: Search = None,
):
    return {
        "places": PlacesRepository(db).list(limit, offset, country, category_id, hidden_gem, q),
        "limit": limit,
        "offset": offset,
    }


@router.get("/categories", response_model=list[Category])
def categories(db: Public, limit: Limit = 100, offset: Offset = 0):
    return CategoriesRepository(db).list(limit, offset)


@router.get("/places/{place_id}", response_model=Place)
def place(place_id: UUID, db: Public):
    result = PlacesRepository(db).get(place_id)
    if result is None:
        raise HTTPException(404, "Published place not found")
    return result


@router.get("/events", response_model=EventsPage)
def events(
    db: Public,
    limit: Limit = 20,
    offset: Offset = 0,
    country: Country = None,
    category_id: UUID | None = None,
    starts_after: AwareDatetime | None = None,
    starts_before: AwareDatetime | None = None,
):
    if starts_after and starts_before and starts_before < starts_after:
        raise HTTPException(422, "Invalid date interval")
    return {
        "events": EventsRepository(db).list(
            limit, offset, country, category_id, starts_after, starts_before
        ),
        "limit": limit,
        "offset": offset,
    }


@router.get("/events/{event_id}", response_model=Event)
def event(event_id: UUID, db: Public):
    result = EventsRepository(db).get(event_id)
    if result is None:
        raise HTTPException(404, "Published event not found")
    return result


@router.get("/trips", response_model=TripsPage)
def trips(session: Session, response: Response, limit: Limit = 20, offset: Offset = 0):
    response.headers["Cache-Control"] = "no-store"
    return {
        "trips": TripsRepository(session.client, session.user_id).list(limit, offset),
        "limit": limit,
        "offset": offset,
    }


@router.post("/trips", response_model=Trip, status_code=201)
def create_trip(data: TripCreate, session: Session, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return TripsRepository(session.client, session.user_id).create(data)


@router.get("/saved", response_model=SavedPage)
def saved(session: Session, response: Response, limit: Limit = 20, offset: Offset = 0):
    response.headers["Cache-Control"] = "no-store"
    return {
        **SavedRepository(session.client, session.user_id).list(limit, offset),
        "limit": limit,
        "offset": offset,
    }


@router.post("/saved", response_model=SavedCreated, status_code=201)
def create_saved(data: SavedCreate, session: Session, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return SavedRepository(session.client, session.user_id).create(data)


@router.delete("/saved/places/{place_id}", status_code=204)
def delete_saved_place(place_id: UUID, session: Session):
    SavedRepository(session.client, session.user_id).delete_place(place_id)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/trips/{trip_id}", response_model=Trip)
def trip_detail(trip_id: UUID, session: Session, response: Response):
    response.headers["Cache-Control"] = "no-store"
    result = TripsRepository(session.client, session.user_id).get(trip_id)
    if result is None:
        raise HTTPException(404, "Trip not found")
    return result


@router.put("/trips/{trip_id}", response_model=Trip)
def update_trip(trip_id: UUID, data: TripUpdate, session: Session, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return TripsRepository(session.client, session.user_id).update(trip_id, data)


@router.delete("/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: UUID, session: Session):
    TripsRepository(session.client, session.user_id).delete(trip_id)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


class AccountProfile(BaseModel):
    id: UUID
    email: str | None
    display_name: str | None
    saved_places_count: int
    trips_count: int


@router.get("/profile", response_model=AccountProfile)
def profile(session: Session, response: Response):
    response.headers["Cache-Control"] = "no-store"
    profile = ProfilesRepository(session.client, session.user_id).get()
    counts = {}
    with database_errors():
        for table in ("saved_places", "trips"):
            result = (
                session.client.table(table)
                .select("id", count="exact", head=True)
                .eq("user_id", str(session.user_id))
                .execute()
            )
            if not isinstance(result.count, int):
                raise HTTPException(503, "Database unavailable")
            counts[table] = result.count
    return {
        "id": session.user_id,
        "email": session.email,
        "display_name": profile.display_name
        if profile and profile.display_name
        else session.display_name,
        "saved_places_count": counts["saved_places"],
        "trips_count": counts["trips"],
    }


@router.delete("/saved/events/{event_id}", status_code=204)
def delete_saved_event(event_id: UUID, session: Session):
    SavedRepository(session.client, session.user_id).delete_event(event_id)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
