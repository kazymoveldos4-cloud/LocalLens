import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { kk } from "../../shared/i18n";
import { worldPoints, type DemoEvent } from "../../shared/features/data";
import {
  FeaturePage,
  SaveButton,
  DeviceNotice,
} from "../../shared/features/FeatureUI";
export function EventDetails({
  event,
  onBack,
}: {
  event: DemoEvent;
  onBack: () => void;
}) {
  const copy = kk.featurePages.eventRecords[event.id],
    point = worldPoints.find((p) => p.id === event.photo)!;
  return (
    <FeaturePage
      title={copy.name}
      actions={
        <button className="button secondary" onClick={onBack}>
          <ArrowLeft size={16} />
          {kk.featurePages.back}
        </button>
      }
    >
      <div className="feature-event-detail">
        <figure>
          <img
            src={point.image}
            alt={kk.discovery.destinations[event.photo].alt}
          />
          <figcaption>{kk.featurePages.illustration}</figcaption>
        </figure>
        <div>
          <span className="feature-tag">{kk.featurePages.demo}</span>
          <h2>
            {copy.city}
            <span aria-hidden="true"> · </span>
            {copy.country}
          </h2>
          <p>{copy.description}</p>
          <p className="feature-notice">{kk.featurePages.eventNotice}</p>
          <p>{kk.featurePages.dateUnknown}</p>
          <div className="feature-detail-actions">
            <a
              href={event.source}
              className="button primary"
              target="_blank"
              rel="noopener noreferrer"
            >
              {kk.featurePages.official}
              <ArrowUpRight size={16} />
            </a>
            <SaveButton eventId={event.id} />
          </div>
          <DeviceNotice />
        </div>
      </div>
    </FeaturePage>
  );
}
