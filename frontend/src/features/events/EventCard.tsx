import { CalendarDays, ArrowUpRight } from "lucide-react";
import { kk } from "../../shared/i18n";
import { type DemoEvent, worldPoints } from "../../shared/features/data";
import { SaveButton } from "../../shared/features/FeatureUI";
export function EventCard({
  event,
  onOpen,
}: {
  event: DemoEvent;
  onOpen: () => void;
}) {
  const copy = kk.featurePages.eventRecords[event.id];
  const photo = worldPoints.find((p) => p.id === event.photo)!;
  return (
    <article className="feature-event-card">
      <button
        className="feature-event-cover"
        onClick={onOpen}
        aria-label={copy.name}
      >
        <img
          src={photo.image}
          alt={kk.discovery.destinations[event.photo].alt}
          width={800}
          height={500}
          loading="lazy"
        />
        <span className="feature-illustration">
          {kk.featurePages.illustration}
        </span>
      </button>
      <div className="feature-event-body">
        <span className="feature-tag">{kk.featurePages.demo}</span>
        <h2>{copy.name}</h2>
        <p>
          {copy.city}
          <span aria-hidden="true"> · </span>
          {copy.country}
        </p>
        <small className="feature-event-date">
          <CalendarDays size={14} />
          {kk.featurePages.dateUnknown}
        </small>
        <div className="feature-card-actions">
          <button className="feature-text-button" onClick={onOpen}>
            {kk.featurePages.details}
            <ArrowUpRight size={15} />
          </button>
          <SaveButton eventId={event.id} />
        </div>
      </div>
    </article>
  );
}
