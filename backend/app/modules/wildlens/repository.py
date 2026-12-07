import re
import unicodedata
from uuid import UUID

from fastapi import HTTPException

from app.core.database import database_errors
from app.models.catalog import Place
from app.modules.explore.repository import PLACE_FIELDS
from app.modules.wildlens.schemas import Analysis, HistoryItem, SearchDocument

FIELDS = "id,created_at,status,result,place_ids"


def normalized(text):
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold()))


class WildLensRepository:
    def __init__(self, session):
        self.client, self.owner = session.client, str(session.user_id)

    def ready(self):
        with database_errors():
            self.client.table("wildlens_searches").select(FIELDS).eq("user_id", self.owner).limit(
                1
            ).execute()

    def catalog(self):
        # Bounded deterministic pool; don't claim global search beyond available public catalog.
        with database_errors():
            rows = (
                self.client.table("places")
                .select(PLACE_FIELDS)
                .eq("is_published", True)
                .eq("is_public_landmark", True)
                .order("id")
                .limit(500)
                .execute()
                .data
            )
            return [Place.model_validate(row) for row in rows]

    def category_names(self):
        with database_errors():
            rows = self.client.table("categories").select("id,name,slug").limit(100).execute().data
            return {row["id"]: row["name"] + " " + row["slug"] for row in rows}

    def match(self, result, rows):
        if result.privacy_sensitive or result.confidence == "unknown":
            return []
        categories = self.category_names()
        scored = {}
        for h in result.hypotheses:
            if h.confidence == "unknown":
                continue
            # Alternative names are untrusted search terms, never new catalog identities.
            names = {normalized(h.name), *(normalized(k) for k in h.keywords)}
            terms = set(normalized(" ".join([h.region, h.category, *h.keywords])).split())
            for p in rows:
                if normalized(p.name) in names and normalized(h.country) == normalized(p.country):
                    evidence = normalized(
                        " ".join(
                            [p.city or "", *p.culture_tags, categories.get(str(p.category_id), "")]
                        )
                    )
                    score = sum(t in evidence.split() for t in terms)
                    scored[p.id] = max(scored.get(p.id, -1), score)
        # Catalog association does NOT verify where the photo was taken.
        return sorted(scored, key=lambda key: (-scored[key], str(key)))[:8]

    def manual(self, hint):
        terms = set(normalized(hint).split())
        categories = self.category_names()
        scored = []
        for p in self.catalog():
            text = normalized(
                " ".join(
                    [
                        p.name,
                        p.country,
                        p.city or "",
                        p.description,
                        *p.culture_tags,
                        categories.get(str(p.category_id), ""),
                    ]
                )
            )
            score = sum(t in text.split() for t in terms)
            if score:
                scored.append((score, p))
        scored.sort(key=lambda x: (-x[0], str(x[1].id)))
        return [p for _, p in scored[:8]]

    def save(self, result, ids):
        with database_errors():
            rows = (
                self.client.table("wildlens_searches")
                .insert(
                    {
                        "user_id": self.owner,
                        "external_processing_consent": True,
                        "status": "unknown" if result.confidence == "unknown" else "completed",
                        "result": result.model_dump(mode="json"),
                        "place_ids": [str(i) for i in ids],
                    }
                )
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(503, "History save unavailable")
            return self.document(rows[0])

    def document(self, row):
        result = Analysis.model_validate(row["result"])
        wanted = set(row["place_ids"])
        places = (
            [] if result.privacy_sensitive else [p for p in self.catalog() if str(p.id) in wanted]
        )
        return SearchDocument(
            id=row["id"],
            created_at=row["created_at"],
            status=row["status"],
            result=result,
            place_ids=[p.id for p in places],
            places=places,
        )

    def history(self, limit, offset):
        with database_errors():
            rows = (
                self.client.table("wildlens_searches")
                .select("id,created_at,status")
                .eq("user_id", self.owner)
                .neq("status", "legacy")
                .order("created_at", desc=True)
                .order("id")
                .range(offset, offset + limit - 1)
                .execute()
                .data
            )
            return [HistoryItem.model_validate(row) for row in rows]

    def get(self, key: UUID):
        with database_errors():
            rows = (
                self.client.table("wildlens_searches")
                .select(FIELDS)
                .eq("user_id", self.owner)
                .eq("id", str(key))
                .neq("status", "legacy")
                .limit(1)
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(404, "Search not found")
            return self.document(rows[0])

    def delete(self, key: UUID):
        self.get(key)
        with database_errors():
            self.client.table("wildlens_searches").delete().eq("user_id", self.owner).eq(
                "id", str(key)
            ).execute()
