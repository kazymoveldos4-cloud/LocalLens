import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { kk, userError } from "../../shared/i18n";
import { removeSavedEvent } from "../../lib/events";
import { useEventLibrary } from "./useEventLibrary";
import { EventCard } from "./EventCard";
export function SavedEventsPanel() {
  const navigate = useNavigate();
  const library = useEventLibrary(),
    [error, setError] = useState("");
  return (
    <section>
      <h2>{kk.events6.saved}</h2>
      <button
        className="feature-text-button"
        disabled={library.loading}
        onClick={library.refresh}
      >
        {kk.events6.refresh}
      </button>
      {library.loading && <p role="status">{kk.events6.loading}</p>}
      {(error || library.error) && (
        <p className="feature-error" role="alert">
          {error || library.error}
        </p>
      )}
      {!library.loading && !library.error && !library.rows.length && (
        <p>{kk.events6.noneSaved}</p>
      )}
      <div className="feature-event-grid">
        {library.rows.map((row) =>
          row.event ? (
            <EventCard
              key={row.id}
              event={row.event}
              onOpen={() => navigate("/events?event=" + row.event_id)}
              onSave={() => void library.toggle(row.event!)}
              saved
              busy={library.pending.includes(row.event_id)}
            />
          ) : (
            <article className="feature-saved-route" key={row.id}>
              <p>{kk.events6.unavailableEvent}</p>
              <button
                className="feature-text-button"
                onClick={() => {
                  void removeSavedEvent(
                    row.event_id,
                    new AbortController().signal,
                  )
                    .then(library.refresh)
                    .catch((e) => setError(userError(e)));
                }}
              >
                {kk.events6.unsave}
              </button>
            </article>
          ),
        )}
      </div>
      <small className="feature-muted">
        {kk.events6.source} · {kk.events6.privacy}
      </small>
      <Link className="feature-text-button" to="/events">
        {kk.nav.events}
      </Link>
    </section>
  );
}
