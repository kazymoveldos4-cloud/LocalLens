import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MapPin, Trash2, ArrowUpRight } from "lucide-react";
import { kk, format } from "../../shared/i18n";
import { useLibrary, removeRoute } from "../../shared/features/library";
import { demoEvents, type MapPoint } from "../../shared/features/data";
import {
  FeaturePage,
  DeviceNotice,
  EmptyState,
  PointCard,
  PointDetails,
} from "../../shared/features/FeatureUI";
import { EventCard } from "../events/EventCard";
export function SavedPage() {
  const { data } = useLibrary();
  const [type, setType] =
    useState<keyof typeof kk.featurePages.savedTypes>("all");
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const navigate = useNavigate();
  const showPlaces = type === "all" || type === "places",
    showEvents = type === "all" || type === "events",
    showRoutes = type === "all" || type === "routes";
  const count =
    (showPlaces ? data.places.length : 0) +
    (showEvents ? data.events.length : 0) +
    (showRoutes ? data.routes.length : 0);
  return (
    <FeaturePage title={kk.nav.saved} subtitle={kk.featurePages.savedSubtitle}>
      <DeviceNotice />
      <div className="feature-tabs" aria-label={kk.featurePages.category}>
        {Object.entries(kk.featurePages.savedTypes).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={type === key}
            onClick={() => setType(key as typeof type)}
          >
            {label}
          </button>
        ))}
      </div>
      {!count && (
        <EmptyState
          title={kk.featurePages.emptySaved}
          description={kk.featurePages.emptySavedText}
          action={
            <Link className="button primary" to="/explore">
              {kk.featurePages.browse}
              <ArrowUpRight size={16} />
            </Link>
          }
        />
      )}
      <div className="feature-saved-grid">
        {showPlaces &&
          data.places.map((point) => (
            <PointCard
              key={point.id}
              point={point}
              onSelect={setSelected}
              onDetails={setSelected}
            />
          ))}
        {showEvents &&
          data.events.map((id) => {
            const event = demoEvents.find((e) => e.id === id)!;
            return (
              <EventCard
                key={id}
                event={event}
                onOpen={() => navigate("/events?event=" + id)}
              />
            );
          })}
        {showRoutes &&
          data.routes.map((route) => {
            const points = route.days.flatMap((d) => d.stops);
            const image = points.find((p) => p.image)?.image;
            return (
              <article className="feature-saved-route" key={route.id}>
                {image ? (
                  <img src={image} alt={route.title} />
                ) : (
                  <div className="feature-route-cover">
                    <MapPin size={35} />
                  </div>
                )}
                <div>
                  <span className="feature-tag">
                    {kk.featurePages.localPlan}
                  </span>
                  <h2>{route.title}</h2>
                  <p>
                    {format(kk.featurePages.daysCount, {
                      count: route.days.length,
                    })}
                    <span aria-hidden="true"> · </span>
                    {format(kk.featurePages.stopsCount, {
                      count: points.length,
                    })}
                  </p>
                  <div className="feature-card-actions">
                    <Link
                      className="feature-text-button"
                      to={
                        "/route-planner?draft=" + encodeURIComponent(route.id)
                      }
                    >
                      {kk.featurePages.openRoute}
                      <ArrowUpRight size={15} />
                    </Link>
                    <button
                      className="icon-button"
                      aria-label={kk.featurePages.remove}
                      onClick={() => removeRoute(route.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
      </div>
      <PointDetails point={selected} onClose={() => setSelected(null)} />
    </FeaturePage>
  );
}
