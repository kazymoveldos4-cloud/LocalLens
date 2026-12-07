import { ArrowLeft } from "lucide-react";
import { kk } from "../../shared/i18n";
import type { TravelEvent } from "../../lib/events";
import { FeaturePage } from "../../shared/features/FeatureUI";
import { PointMap } from "../../shared/features/PointMap";
import { EventImage } from "./EventImage";
import {
  eventDate,
  eventPrice,
  eventPoint,
  updatedDate,
  eventCountry,
} from "./presentation";
import { TicketLink } from "./TicketLink";
import { EventTripAction } from "./EventTripAction";
export function EventDetails({
  event,
  onBack,
  onSave,
  saved,
  busy,
}: {
  event: TravelEvent;
  onBack: () => void;
  onSave: () => void;
  saved: boolean;
  busy: boolean;
}) {
  const point = eventPoint(event);
  return (
    <FeaturePage
      title={event.name}
      actions={
        <button className="button secondary" onClick={onBack}>
          <ArrowLeft size={16} />
          {kk.featurePages.back}
        </button>
      }
    >
      <div className="feature-event-detail">
        <figure>
          <EventImage event={event} />
          <figcaption>{kk.events6.source}</figcaption>
        </figure>
        <div>
          <span className="feature-tag">
            {kk.events6.categories[event.category]}
          </span>
          <h2>{event.venue ?? kk.events6.unknownVenue}</h2>
          <p>
            {event.city} · {eventCountry(event)}
          </p>
          <p>{event.address}</p>
          <p>{eventDate(event)}</p>
          <p>
            {kk.events6.status[event.status]} · {kk.events6.phase[event.phase]}
          </p>
          {event.description && <p>{event.description}</p>}
          {event.evidence && <>
            <p>{event.evidence.schedule_note}</p>
            <small>{kk.events6.venuePoint}</small>
          </>}
          <strong>{eventPrice(event)}</strong>
          <small>{event.evidence?.price_note ?? kk.events6.priceNote}</small>
          <div className="feature-detail-actions">
            <TicketLink event={event} />
            <button
              className="button secondary"
              disabled={busy || !event.catalogued}
              onClick={onSave}
            >
              {saved ? kk.events6.unsave : kk.events6.save}
            </button>
          </div>
          {!event.catalogued && <p>{kk.events6.notCatalogued}</p>}
          <small>
            {kk.events6.updated}: {updatedDate(event.updated_at)}
          </small>
        </div>
      </div>
      {point && (
        <div className="feature-result-map">
          <PointMap points={[point]} activeId={point.id} />
        </div>
      )}
      <EventTripAction event={event} />
      <small className="feature-muted">
        {kk.events6.source} · {kk.events6.privacy}
      </small>
    </FeaturePage>
  );
}
