import { useEffect, useState } from "react";
import { loadPlaces, type Place } from "../../../lib/ai";
import { HomePlaceCard } from "../../../shared/components/HomePlaceCard";
import { kk } from "../../../shared/i18n";
export function BackendCatalog() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState("loading");
    void loadPlaces()
      .then((items) => {
        if (active) {
          setPlaces(items);
          setState("ready");
        }
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  return (
    <details className="backend-catalog">
      <summary>{kk.discovery.catalog}</summary>
      <p>{kk.discovery.catalogNote}</p>
      {state === "ready" && places.length > 0 ? (
        <div className="home-place-grid">
          {places.map((place) => (
            <HomePlaceCard key={place.id} place={place} />
          ))}
        </div>
      ) : (
        <div role="status">
          <p>
            {state === "loading"
              ? kk.home.placesLoading
              : state === "error"
                ? kk.errors.catalog
                : kk.home.placesEmpty}
          </p>
          {state === "error" && (
            <button
              className="button secondary"
              onClick={() => setAttempt((v) => v + 1)}
            >
              {kk.common.retry}
            </button>
          )}
        </div>
      )}
    </details>
  );
}
