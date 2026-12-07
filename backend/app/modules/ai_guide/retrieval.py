import re

from app.modules.explore.repository import CategoriesRepository, PlacesRepository

# Only fixed aliases are interpolated; natural-language input is ranked in Python.
ALIASES = {
    "жапон": "Жапония",
    "japan": "Жапония",
    "япон": "Жапония",
    "итал": "Италия",
    "ital": "Италия",
    "коре": "Оңтүстік Корея",
    "korea": "Оңтүстік Корея",
    "франц": "Франция",
    "france": "Франция",
    "исланд": "Исландия",
    "iceland": "Исландия",
    "норв": "Норвегия",
    "norway": "Норвегия",
    "түрк": "Түркия",
    "турц": "Түркия",
    "turk": "Түркия",
    "индон": "Индонезия",
    "indonesia": "Индонезия",
    "таил": "Таиланд",
    "thailand": "Таиланд",
    "қазақ": "Қазақстан",
    "казах": "Қазақстан",
}


def retrieve(client, data, history):
    text = " ".join(
        [m["text"] for m in history[-6:] if m["role"] == "user"] + [data.message]
    ).casefold()
    f = data.filters
    country = f.country
    if country:
        country = next((v for k, v in ALIASES.items() if k in country.casefold()), country)
    if not country:
        # The latest explicit destination takes precedence over older dialogue.
        matches = [(text.rfind(k), v) for k, v in ALIASES.items() if k in text]
        if matches:
            country = max(matches)[1]
    latest = data.message.casefold()
    europe = any(k in latest for k in ("еуроп", "европ", "europ"))
    if europe and not f.country and not any(k in latest for k in ALIASES):
        country = None
    categories = CategoriesRepository(client).list(100)
    hidden = f.hidden_gem
    if hidden is None and any(k in text for k in ("жасырын", "hidden", "скрыт", "малоизвест")):
        hidden = True
    rows = PlacesRepository(client).list(
        100, 0, country=country, category_id=f.category_id, hidden_gem=hidden
    )
    if europe and not country:
        rows = [
            p
            for p in rows
            if p.country
            in {
                "Италия",
                "Франция",
                "Исландия",
                "Норвегия",
                "Испания",
                "Швейцария",
                "Ұлыбритания",
                "Italy",
                "France",
                "Iceland",
                "Norway",
                "Spain",
                "Switzerland",
            }
        ]
    if f.city:
        rows = [p for p in rows if p.city and f.city.casefold() in p.city.casefold()]
    tokens = set(re.findall(r"[^\W_]{3,}", text + " " + " ".join(f.interests).casefold()))

    def score(p):
        fields = " ".join(
            [p.name, p.country, p.city or "", p.description, *p.culture_tags]
        ).casefold()
        return sum(1 for t in tokens if t in fields)

    rows = [p for p in rows if p.is_public_landmark]
    rows.sort(key=lambda p: (-score(p), str(p.id)))
    selected = rows[:8]
    # Bound the outbound context, not the consultation's scope. Never send all 50.
    catalog = [
        {
            "id": str(p.id),
            "name": p.name,
            "country": p.country,
            "city": p.city,
            "description": p.description[:800],
            "category_id": str(p.category_id) if p.category_id else None,
            "hidden_gem": p.is_hidden_gem,
        }
        for p in selected
    ]
    used = {p.category_id for p in selected}
    return selected, {
        "places": catalog,
        "categories": [c.model_dump(mode="json") for c in categories if c.id in used],
    }
