"""Administrative SQL export only; never executed by user-facing endpoints."""


def literal(value):
    return "null" if value is None else "'" + str(value).replace("'", "''") + "'"


def import_sql(events):
    rows = [
        "-- Provider content: bounded retention. Review before manual owner application.",
        "begin;",
        "set local standard_conforming_strings=on;",
    ]
    for e in events:
        payload = e.model_dump_json()
        values = [
            literal(str(e.id)),
            literal(e.name),
            literal(e.country),
            literal(e.city),
            literal(e.description or ""),
            literal(e.starts_at.isoformat() if e.starts_at else None),
            literal(e.ends_at.isoformat() if e.ends_at else None),
            literal(e.ticket_url),
            literal(e.updated_at.isoformat()),
            "true",
            literal(e.source),
            literal(e.external_id),
            literal(e.category),
            literal(e.country_code),
            literal(e.updated_at.isoformat()),
            literal(e.expires_at.isoformat()),
            literal(e.status),
            literal(payload) + "::jsonb",
        ]
        cols = (
            "id,name,country,city,description,starts_at,ends_at,source_url,verified_at,"
            "is_published,source,external_id,event_category,country_code,updated_at,expires_at,"
            "event_status,event_payload"
        )
        updates = ",".join(
            c + "=excluded." + c
            for c in cols.split(",")
            if c not in {"id", "source", "external_id"}
        )
        rows.append(
            "insert into public.events("
            + cols
            + ") values("
            + ",".join(values)
            + ") on conflict(source,external_id) do update set "
            + updates
            + " where public.events.updated_at<=excluded.updated_at;"
        )
    rows += ["select public.prune_ticketmaster_events();", "commit;"]
    return "\n".join(rows) + "\n"
