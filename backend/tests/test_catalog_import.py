import json
from copy import deepcopy

import pytest

from app.modules.explore.importer import DATA, main, render_sql, validate_catalog


def load():
    return (
        json.loads((DATA / "places.v1.json").read_text(encoding="utf8")),
        json.loads((DATA / "places.evidence.v1.json").read_text(encoding="utf8")),
    )


def test_all_50_verified_unique_public_places():
    data, evidence = load()
    catalog = validate_catalog(data, evidence)
    assert len(catalog.places) == 50
    assert len({p.country for p in catalog.places}) == 16
    assert sum(p.is_hidden_gem for p in catalog.places) == 11
    assert all(p.is_public_landmark and p.is_published for p in catalog.places)
    assert all(any(c in p.description.lower() for c in "әіңғүұқөһы") for p in catalog.places)


@pytest.mark.parametrize(
    "patch",
    [
        {"latitude": 91},
        {"longitude": float("nan")},
        {"latitude": 0},
        {"city": ""},
        {"description": ""},
        {"is_public_landmark": False},
        {"source_url": "https://example.test/unverified"},
        {"country": "Unverified"},
        {"id": "10000000-0000-4000-8000-000000000001"},
        {"category_id": "10000000-0000-4000-8000-000000000001"},
        {"wikidata_id": "Q0"},
        {"verified_at": "2999-01-01T00:00:00Z"},
        {"name": "\x00bad"},
    ],
)
def test_bad_records_fail_validation(patch):
    data, evidence = load()
    data["places"][0].update(patch)
    with pytest.raises(ValueError):
        validate_catalog(data, evidence)


def test_duplicates_fail_validation():
    data, evidence = load()
    data["places"].append(deepcopy(data["places"][0]))
    with pytest.raises(ValueError, match="Duplicate"):
        validate_catalog(data, evidence)


@pytest.mark.parametrize(
    "patch",
    [
        {"source_http_status": 404},
        {"revision": None},
        {"coordinate_http_status": 500},
        {"country_qids": []},
        {"coordinate_source_url": "https://example.test/not-the-source"},
    ],
)
def test_unverified_evidence_rejected(patch):
    data, evidence = load()
    evidence["records"][data["places"][0]["wikidata_id"]].update(patch)
    with pytest.raises(ValueError):
        validate_catalog(data, evidence)


def test_dry_run_writes_no_sql_and_reports_failures(tmp_path, capsys):
    report = tmp_path / "report.json"
    assert main(["--dry-run", "--report", str(report)]) == 0
    assert json.loads(report.read_text(encoding="utf8"))["written_to_database"] is False
    broken = tmp_path / "broken.json"
    broken.write_text("{}")
    assert main(["--input", str(broken), "--report", str(report)]) == 1
    assert json.loads(report.read_text(encoding="utf8"))["errors"]
    assert not list(tmp_path.glob("*.sql"))


def test_sql_export_is_deterministic_and_literal_escaped(tmp_path):
    data, evidence = load()
    data["places"][0]["name"] = "Токио ' мұнарасы"
    catalog = validate_catalog(data, evidence)
    first = render_sql(catalog)
    assert first == render_sql(catalog)
    assert "Токио '' мұнарасы" in first and "on conflict(id)" in first
    assert "disable row level security" not in first.lower()
    out = tmp_path / "review.sql"
    assert main(["--output-sql", str(out)]) == 0
    assert out.read_bytes().startswith(b"--")
