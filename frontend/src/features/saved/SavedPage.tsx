import { SavedEventsPanel } from "../events/SavedEventsPanel";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapPin, Trash2, ArrowUpRight } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { useCloud, refreshCloud } from "../../lib/cloud";
import { deleteTrip } from "../../lib/account";
import { catalogPoint } from "../../shared/features/catalogData";
import { kk, format } from "../../shared/i18n";
import {
  FeaturePage,
  PointCard,
  PointDetails,
  EmptyState,
} from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import type { MapPoint } from "../../shared/features/data";
import { DeviceSavedPage } from "./DeviceSavedPage";
export function SavedPage() {
  const [params] = useSearchParams();
  return params.get("device") === "1" ? <DeviceSavedPage /> : <CloudSaved />;
}
function CloudSaved() {
  const auth = useAuth(),
    cloud = useCloud();
  const [type, setType] = useState<"all" | "places" | "routes" | "events">(
      "all",
    ),
    [selected, setSelected] = useState<MapPoint | null>(null),
    [error, setError] = useState(""),
    [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    setSelected(null);
    setError("");
    setPending(null);
  }, [auth.session?.user.id]);
  return (
    <FeaturePage
      title={kk.nav.saved}
      subtitle={kk.account.savedSubtitle}
      actions={
        auth.session && (
          <button
            className="button secondary"
            onClick={() => void refreshCloud()}
            disabled={cloud.loading}
          >
            {kk.account.retry}
          </button>
        )
      }
    >
      {!auth.session ? (
        <AccountRequired />
      ) : (
        <>
          <div className="feature-tabs">
            {(["all", "places", "routes", "events"] as const).map((key) => (
              <button
                key={key}
                aria-pressed={type === key}
                onClick={() => setType(key)}
              >
                {key === "events"
                  ? kk.nav.events
                  : kk.featurePages.savedTypes[key]}
              </button>
            ))}
          </div>
          {(type === "events" || type === "all") && <SavedEventsPanel />}
          {type !== "events" && (
            <>
              {cloud.loading && <p role="status">{kk.account.loading}</p>}
              {error && (
                <p role="alert" className="feature-error">
                  {error}
                </p>
              )}
              {!cloud.loading &&
                !cloud.error &&
                type !== "all" &&
                !(type === "routes"
                  ? cloud.trips.length
                  : type === "places"
                    ? cloud.places.length
                    : cloud.trips.length + cloud.places.length) && (
                  <EmptyState
                    title={kk.featurePages.emptySaved}
                    action={
                      <Link className="button primary" to="/explore">
                        {kk.featurePages.browse}
                      </Link>
                    }
                  />
                )}
              <div className="feature-saved-grid">
                {type !== "routes" &&
                  cloud.places.map((row) =>
                    row.place ? (
                      <PointCard
                        key={row.id}
                        point={catalogPoint(row.place)}
                        onSelect={setSelected}
                        onDetails={setSelected}
                      />
                    ) : (
                      <article className="feature-saved-route" key={row.id}>
                        <div className="feature-route-cover">
                          <MapPin size={30} />
                        </div>
                        <div>
                          <h2>{kk.account.unavailablePlace}</h2>
                          <UnavailableSave id={row.place_id} />
                        </div>
                      </article>
                    ),
                  )}
                {type !== "places" &&
                  cloud.trips.map((trip) => (
                    <article className="feature-saved-route" key={trip.id}>
                      <div className="feature-route-cover">
                        <MapPin size={35} />
                      </div>
                      <div>
                        <h2>{trip.title}</h2>
                        <p>
                          {trip.destination_country}
                          {trip.destination_city && (
                            <span>{" · " + trip.destination_city}</span>
                          )}
                        </p>
                        <p>
                          {format(kk.featurePages.daysCount, {
                            count: trip.days.length,
                          })}
                          {" · "}
                          {format(kk.featurePages.stopsCount, {
                            count: trip.days.reduce(
                              (n, d) => n + d.stops.length,
                              0,
                            ),
                          })}
                        </p>
                        {trip.start_date && (
                          <p>
                            {trip.start_date}
                            {" – "}
                            {trip.end_date}
                          </p>
                        )}
                        <div className="feature-card-actions">
                          <Link
                            className="feature-text-button"
                            to={"/route-planner?trip=" + trip.id}
                          >
                            {kk.account.editTrip}
                            <ArrowUpRight size={15} />
                          </Link>
                          <button
                            className="icon-button"
                            aria-label={kk.account.deleteTrip}
                            disabled={pending === trip.id}
                            onClick={() => {
                              setPending(trip.id);
                              setError("");
                              void deleteTrip(trip.id)
                                .then(() => refreshCloud())
                                .catch((e) => setError(e.message))
                                .finally(() => setPending(null));
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
              </div>
            </>
          )}
        </>
      )}
      <details>
        <summary>{kk.account.localData}</summary>
        <p>{kk.account.localNotice}</p>
        <Link className="feature-text-button" to="/saved?device=1">
          {kk.account.localData}
        </Link>
      </details>
      <PointDetails point={selected} onClose={() => setSelected(null)} />
    </FeaturePage>
  );
}
import { CloudSaveButton as UnavailableSave } from "../../shared/features/CloudSaveButton";
