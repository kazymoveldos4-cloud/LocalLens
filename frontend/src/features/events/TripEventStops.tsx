import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { eventDetail, type TravelEvent } from "../../lib/events";
import type { CloudDay } from "../../lib/account";
import { kk } from "../../shared/i18n";
import { eventDate } from "./presentation";
export function TripEventStops({
  stops,
  onRemove,
  busy,
}: {
  stops: NonNullable<CloudDay["event_stops"]>;
  onRemove: (id: string) => void;
  busy: boolean;
}) {
  const [rows, setRows] = useState<Record<string, TravelEvent>>({});
  useEffect(() => {
    const c = new AbortController();
    setRows({});
    for (const s of stops)
      void eventDetail(s.event_id, c.signal)
        .then((e) => {
          if (!c.signal.aborted) setRows((old) => ({ ...old, [e.id]: e }));
        })
        .catch(() => {});
    return () => c.abort();
  }, [stops]);
  if (!stops.length) return null;
  return (
    <section>
      <h3>{kk.nav.events}</h3>
      <ul className="feature-stop-list">
        {stops.map((s) => (
          <li key={s.event_id}>
            <Link to={"/events?event=" + s.event_id}>
              {rows[s.event_id]?.name ?? kk.events6.unavailableEvent}
            </Link>
            {rows[s.event_id] && <small>{eventDate(rows[s.event_id])}</small>}
            <button
              className="feature-text-button"
              disabled={busy}
              onClick={() => onRemove(s.event_id)}
            >
              {kk.featurePages.remove}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
