"""Small curated public landmark catalog. No AI-generated names/coordinates/sources.

Reference points are UNESCO property coordinates, NOT visitor entrances or road
access. Verified 2026-11-14. No database changes or live scraping at runtime.
"""

from pydantic import BaseModel


class Place(BaseModel):
    id: str
    name: str
    country: str
    latitude: float
    longitude: float
    tags: tuple[str, ...]
    source_url: str
    coordinate_source_url: str


PLACES = (
    Place(
        id="unesco-1103",
        name="Мавзолей Ходжи Ахмеда Ясави",
        country="Казахстан",
        latitude=43 + 17 / 60 + 51.7 / 3600,
        longitude=68 + 16 / 60 + 15.8 / 3600,
        tags=("culture", "history", "architecture"),
        source_url="https://whc.unesco.org/en/list/1103/",
        coordinate_source_url="https://whc.unesco.org/en/list/1103/maps/",
    ),
    Place(
        id="unesco-1145",
        name="Петроглифы археологического ландшафта Танбалы",
        country="Казахстан",
        latitude=43 + 48 / 60 + 12 / 3600,
        longitude=75 + 32 / 60 + 6 / 3600,
        tags=("culture", "history", "outdoors"),
        source_url="https://whc.unesco.org/en/list/1145/",
        coordinate_source_url="https://whc.unesco.org/en/list/1145/maps/",
    ),
)
BY_ID = {place.id: place for place in PLACES}


def model_catalog() -> list[dict]:
    # No exact coordinates, user locations or third-party URLs need to go to Gemini.
    return [{"id": p.id, "name": p.name, "country": p.country, "tags": p.tags} for p in PLACES]
