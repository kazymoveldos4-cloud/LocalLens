"""Offline catalog validation and SQL generation. Never connects to a database."""

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from pydantic import AwareDatetime, Field, ValidationError, model_validator

from app.models.base import Input
from app.models.catalog import Category, Place

DATA = Path(__file__).resolve().parents[3] / "data"
COUNTRY_QIDS = {
    "Жапония": "Q17",
    "Оңтүстік Корея": "Q884",
    "Италия": "Q38",
    "Франция": "Q142",
    "Исландия": "Q189",
    "Норвегия": "Q20",
    "Түркия": "Q43",
    "Индонезия": "Q252",
    "Таиланд": "Q869",
    "Қазақстан": "Q232",
    "Испания": "Q29",
    "Ұлыбритания": "Q145",
    "АҚШ": "Q30",
    "Аустралия": "Q408",
    "Сингапур": "Q334",
    "Бразилия": "Q155",
}


class ImportPlace(Place):
    model_config = {"extra": "forbid"}
    wikidata_id: str = Field(pattern=r"^Q[1-9][0-9]*$")
    city: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=1000)
    verified_at: AwareDatetime
    is_public_landmark: bool
    is_published: bool

    @model_validator(mode="after")
    def public_provenance(self):
        source = f"https://www.wikidata.org/wiki/{self.wikidata_id}"
        if self.id != uuid5(NAMESPACE_URL, source):
            raise ValueError("ID must be deterministic UUIDv5 of the Wikidata source")
        if str(self.source_url) != source:
            raise ValueError("Source must match Wikidata ID")
        if str(self.coordinate_source_url) != (
            f"https://www.wikidata.org/wiki/Special:EntityData/{self.wikidata_id}.json"
        ):
            raise ValueError("Coordinate source must match the verified entity")
        if not self.is_public_landmark or not self.is_published:
            raise ValueError("Only reviewed public tourist landmarks may be exported")
        if self.verified_at > datetime.now(timezone.utc):
            raise ValueError("Verification date cannot be in the future")
        for value in (self.name, self.country, self.city, self.description):
            if "\x00" in value or not value.strip():
                raise ValueError("Blank text or NUL is not permitted")
        return self


class Catalog(Input):
    version: int = Field(ge=1, le=1)
    license: str
    categories: list[Category] = Field(min_length=1, max_length=100)
    places: list[ImportPlace] = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def unique_references(self):
        for key in ("id", "wikidata_id", "source_url"):
            values = [getattr(p, key) for p in self.places]
            if len(set(values)) != len(values):
                raise ValueError(f"Duplicate place {key}")
        names = [(p.name.casefold(), p.country.casefold()) for p in self.places]
        if len(set(names)) != len(names):
            raise ValueError("Duplicate name and country")
        for key in ("id", "slug"):
            values = [getattr(c, key) for c in self.categories]
            if len(set(values)) != len(values):
                raise ValueError(f"Duplicate category {key}")
        catids = {c.id for c in self.categories}
        if any(p.category_id not in catids for p in self.places):
            raise ValueError("Unknown category reference")
        for c in self.categories:
            if not re.fullmatch(r"[a-z][a-z0-9-]{0,63}", c.slug):
                raise ValueError("Invalid category slug")
            if c.id != uuid5(
                NAMESPACE_URL, "https://locallens.app/catalog/v1/categories/" + c.slug
            ):
                raise ValueError("Category ID must be deterministic")
        return self


def validate_catalog(data: dict, evidence: dict) -> Catalog:
    catalog = Catalog.model_validate(data)
    records = evidence.get("records", {})
    if len(records) != len(catalog.places):
        raise ValueError("Evidence count does not match the catalog")
    for place in catalog.places:
        item = records.get(place.wikidata_id, {})
        if item.get("source_http_status") != 200 or item.get("coordinate_http_status") != 200:
            raise ValueError(f"Unverified source: {place.wikidata_id}")
        if not isinstance(item.get("revision"), int) or item["revision"] <= 0:
            raise ValueError("Missing source revision")
        if item.get("source_url") != str(place.source_url) or item.get(
            "coordinate_source_url"
        ) != str(place.coordinate_source_url):
            raise ValueError("Evidence URL mismatch")
        if COUNTRY_QIDS.get(place.country) not in item.get("country_qids", []):
            raise ValueError("Country does not match the verified source")
        if place.verified_at.isoformat().replace("+00:00", "Z") != evidence.get("verified_at"):
            raise ValueError("Verification date does not match evidence")
        statement = item.get("coordinate_statement", {})
        if statement.get("rank") == "deprecated":
            raise ValueError("Deprecated coordinate statement")
        coordinate = statement.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if (coordinate.get("latitude"), coordinate.get("longitude")) != (
            place.latitude,
            place.longitude,
        ):
            raise ValueError(f"Coordinate evidence mismatch: {place.wikidata_id}")
        if coordinate.get("globe") != "http://www.wikidata.org/entity/Q2":
            raise ValueError("Coordinates must be on Earth")
    return catalog


def quote(value: str) -> str:
    if "\x00" in value:
        raise ValueError("NUL is forbidden")
    return "'" + value.replace("'", "''") + "'"


def render_sql(catalog: Catalog) -> str:
    cats = [c.model_dump(mode="json") for c in catalog.categories]
    places = [p.model_dump(mode="json", exclude={"wikidata_id"}) for p in catalog.places]
    # JSON is a single SQL string literal, never interpolated as executable expressions.
    catjson = quote(json.dumps(cats, ensure_ascii=False, allow_nan=False))
    placejson = quote(json.dumps(places, ensure_ascii=False, allow_nan=False))
    return f"""-- LocalLens reviewed catalog v1. MANUAL ADMIN IMPORT ONLY.
-- Generated offline; never run automatically. Review sources and target project first.
-- Requires the Stage 1 schema. Entire import is transactional and repeatable.
begin;
set local standard_conforming_strings = on;
select pg_advisory_xact_lock(4911572322);
create temporary table ll_categories on commit drop as
 select * from jsonb_to_recordset({catjson}::jsonb) as x(id uuid,slug text,name text);
create temporary table ll_places on commit drop as
 select * from jsonb_populate_recordset(null::public.places,{placejson}::jsonb);
do $$ begin
 if exists(select 1 from public.categories c join ll_categories i on c.slug=i.slug
           where c.id<>i.id) then
  raise exception 'Category slug already exists with a different UUID; reconcile manually';
 end if;
 if exists(select 1 from public.categories c join ll_categories i on c.id=i.id
           where c.slug<>i.slug) then
  raise exception 'Category UUID collision; import aborted';
 end if;
 if exists(select 1 from public.places p join ll_places i on
  (p.source_url=i.source_url or (lower(p.name)=lower(i.name) and lower(p.country)=lower(i.country)))
  where p.id<>i.id) then
  raise exception 'Existing place uses a different UUID; reconcile manually, no duplicate inserted';
 end if;
 if exists(select 1 from public.places p join ll_places i on p.id=i.id
           where p.source_url<>i.source_url) then
  raise exception 'Place UUID collision; import aborted';
 end if;
end $$;
insert into public.categories(id,slug,name) select id,slug,name from ll_categories
 on conflict(id) do update set name=excluded.name;
insert into public.places(id,name,country,city,description,latitude,longitude,category_id,
 is_hidden_gem,culture_tags,source_url,coordinate_source_url,verified_at,
 is_public_landmark,is_published)
 select id,name,country,city,description,latitude,longitude,category_id,is_hidden_gem,
 culture_tags,source_url,coordinate_source_url,verified_at,is_public_landmark,is_published
 from ll_places
 on conflict(id) do update set name=excluded.name,country=excluded.country,city=excluded.city,
 description=excluded.description,latitude=excluded.latitude,longitude=excluded.longitude,
 category_id=excluded.category_id,is_hidden_gem=excluded.is_hidden_gem,
 culture_tags=excluded.culture_tags,source_url=excluded.source_url,
 coordinate_source_url=excluded.coordinate_source_url,verified_at=excluded.verified_at;
-- Existing publication/privacy decisions are preserved on rerun.
select count(*) as imported_places from public.places p join ll_places i on p.id=i.id;
commit;
"""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DATA / "places.v1.json")
    parser.add_argument("--evidence", type=Path, default=DATA / "places.evidence.v1.json")
    parser.add_argument("--dry-run", action="store_true", help="Validate only (default)")
    parser.add_argument("--output-sql", type=Path, help="Generate a file for manual SQL Editor use")
    parser.add_argument("--report", type=Path, help="Write a structured local report")
    args = parser.parse_args(argv)
    report = {"ok": False, "database_connected": False, "written_to_database": False}
    try:
        catalog = validate_catalog(
            json.loads(args.input.read_text(encoding="utf-8")),
            json.loads(args.evidence.read_text(encoding="utf-8")),
        )
        if args.dry_run and args.output_sql:
            raise ValueError("--dry-run cannot be combined with --output-sql")
        if args.output_sql:
            args.output_sql.parent.mkdir(parents=True, exist_ok=True)
            args.output_sql.write_text(render_sql(catalog), encoding="utf-8")
        report.update(
            ok=True,
            places=len(catalog.places),
            categories=len(catalog.categories),
            countries=len({p.country for p in catalog.places}),
            hidden_gems=sum(p.is_hidden_gem for p in catalog.places),
            mode="sql_generated" if args.output_sql else "dry_run",
        )
    except (OSError, ValueError, KeyError, TypeError) as exc:
        if isinstance(exc, ValidationError):
            report["errors"] = [
                {"location": list(e["loc"]), "message": e["msg"]} for e in exc.errors()
            ]
        else:
            report["errors"] = [str(exc)]
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
