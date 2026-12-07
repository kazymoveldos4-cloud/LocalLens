import { Link } from "react-router-dom";
import { kk } from "../../shared/i18n";
import type { EventId } from "../../shared/features/data";
import { SaveButton } from "../../shared/features/FeatureUI";
export function LegacySavedEventCard({ id }: { id: EventId }) {
  return (
    <article className="feature-event-card">
      <div className="feature-event-body">
        <span className="feature-tag">{kk.featurePages.deviceOnly}</span>
        <h2>{kk.events6.legacySaved}</h2>
        <p>{kk.events6.legacyNotice}</p>
        <div className="feature-card-actions">
          <Link className="feature-text-button" to="/events">
            {kk.nav.events}
          </Link>
          <SaveButton eventId={id} />
        </div>
      </div>
    </article>
  );
}
