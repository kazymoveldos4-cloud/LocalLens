from uuid import UUID

from fastapi import HTTPException
from supabase import Client

from app.core.database import database_errors
from app.models.trips import Trip, TripCreate, TripUpdate

TRIP_FIELDS = "*,days:trip_days(id,user_id,day_number,stops:trip_stops(*))"


def owned_trip(row: dict, user_id: UUID) -> Trip:
    # Defense in depth: refuse an unexpected owner even if a mock/privileged client leaks it.
    if row.get("user_id") != str(user_id) or any(
        day.get("user_id") != str(user_id)
        or any(
            stop.get("user_id") != str(user_id)
            for stop in [*day["stops"], *day.get("event_stops", [])]
        )
        for day in row["days"]
    ):
        raise HTTPException(403, "Access denied")
    row = {**row, "days": sorted(row["days"], key=lambda d: d["day_number"])}
    for day in row["days"]:
        all_stops = day["stops"]
        day["stops"] = sorted(
            [s for s in all_stops if s.get("place_id")], key=lambda s: s["position"]
        )
        day["event_stops"] = sorted(
            day.get("event_stops", []) + [s for s in all_stops if s.get("event_id")],
            key=lambda s: s["position"],
        )
    return Trip.model_validate(row)


class TripsRepository:
    def __init__(self, client: Client, user_id: UUID):
        self.client, self.user_id = client, user_id

    def list(self, limit: int, offset: int):
        with database_errors():
            rows = (
                self.client.table("trips")
                .select(TRIP_FIELDS)
                .eq("user_id", str(self.user_id))
                .order("created_at", desc=True)
                .order("id")
                .range(offset, offset + limit - 1)
                .execute()
                .data
            )
            return [owned_trip(row, self.user_id) for row in rows]

    def create(self, data: TripCreate):
        # One invoker RPC = one transaction. No partial trip/day/stop writes.
        with database_errors():
            row = self.client.rpc("create_trip", {"p_trip": trip_payload(data)}).execute().data
            return owned_trip(row, self.user_id)

    def get(self, trip_id: UUID):
        with database_errors():
            rows = (
                self.client.table("trips")
                .select(TRIP_FIELDS)
                .eq("id", str(trip_id))
                .eq("user_id", str(self.user_id))
                .limit(1)
                .execute()
                .data
            )
            return owned_trip(rows[0], self.user_id) if rows else None

    def update(self, trip_id: UUID, data: TripUpdate):
        with database_errors():
            row = (
                self.client.rpc(
                    "update_trip",
                    {
                        "p_id": str(trip_id),
                        "p_expected_version": data.expected_version,
                        "p_trip": trip_payload(data),
                    },
                )
                .execute()
                .data
            )
            return owned_trip(row, self.user_id)

    def delete(self, trip_id: UUID):
        with database_errors():
            rows = (
                self.client.table("trips")
                .delete()
                .eq("id", str(trip_id))
                .eq("user_id", str(self.user_id))
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(404, "Trip not found")
            if any(row.get("user_id") != str(self.user_id) for row in rows):
                raise HTTPException(403, "Access denied")


def trip_payload(data):
    result = data.model_dump(mode="json", exclude={"expected_version"}, exclude_none=True)
    for day in result["days"]:
        if not day.get("event_stops"):
            day.pop("event_stops", None)  # Old RPC accepts the exact pre-Stage-6 payload.
    return result
