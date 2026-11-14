from app.modules.explore.catalog import PLACES, Place


def rank_places(interests: list[str], limit: int) -> list[tuple[Place, float]]:
    desired = set(interests)
    ranked = [
        (place, len(desired.intersection(place.tags)) / max(1, len(desired))) for place in PLACES
    ]
    return sorted(ranked, key=lambda pair: (-pair[1], pair[0].id))[:limit]
