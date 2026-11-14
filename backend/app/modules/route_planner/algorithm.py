from math import asin, cos, radians, sin, sqrt

from app.modules.explore.catalog import Place


def distance_km(first: Place, second: Place) -> float:
    lat1, lat2 = radians(first.latitude), radians(second.latitude)
    delta_lat = lat2 - lat1
    delta_lon = radians(second.longitude - first.longitude)
    value = sin(delta_lat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ** 2
    return 6371.0088 * 2 * asin(sqrt(min(1.0, max(0.0, value))))


def plan_route(places: list[Place]) -> tuple[list[Place], float]:
    # Nearest-neighbor heuristic, fixed first stop; not an exact TSP/road solver.
    ordered = [places[0]]
    remaining = list(places[1:])
    total = 0.0
    while remaining:
        next_place = min(remaining, key=lambda p: (distance_km(ordered[-1], p), p.id))
        total += distance_km(ordered[-1], next_place)
        ordered.append(next_place)
        remaining.remove(next_place)
    return ordered, round(total, 3)
