import { Heart, ArrowUpRight } from "lucide-react";
import { kk } from "../../shared/i18n";
import type { TravelEvent } from "../../lib/events";
import { EventImage } from "./EventImage";
import { eventDate, eventPrice, eventCountry } from "./presentation";
export function EventCard({
  event,
  onOpen,
  onSave,
  saved = false,
  busy = false,
}: {
  event: TravelEvent;
  onOpen: () => void;
  onSave: () => void;
  saved?: boolean;
  busy?: boolean;
}) {
  return (
    <article className="feature-event-card">
      <button
        className="feature-event-cover"
        onClick={onOpen}
        aria-label={event.name}
      >
        <EventImage event={event} />
      </button>
      <div className="feature-event-body">
        <span className="feature-tag">
          {kk.events6.categories[event.category]}
        </span>
        <h2>{event.name}</h2>
        <p>{[event.city, eventCountry(event)].filter(Boolean).join(" · ")}</p>
        <small className="feature-event-date">{eventDate(event)}</small>
        <p>{eventPrice(event)}</p>
        <small>
          {kk.events6.status[event.status]} · {kk.events6.phase[event.phase]}
        </small>
        {!event.catalogued && <small>{kk.events6.notCatalogued}</small>}
        <div className="feature-card-actions">
          <button className="feature-text-button" onClick={onOpen}>
            {kk.featurePages.details}
            <ArrowUpRight size={16} />
          </button>
          <button
            className="feature-save"
            disabled={busy || !event.catalogued}
            aria-label={saved ? kk.events6.unsave : kk.events6.save}
            aria-pressed={saved}
            title={!event.catalogued ? kk.events6.notCatalogued : undefined}
            onClick={onSave}
          >
            <Heart size={17} fill={saved ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
    </article>
  );
}
