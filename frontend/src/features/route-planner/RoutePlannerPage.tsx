import { TripEventStops } from "../events/TripEventStops";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, ArrowUp, ArrowDown, Trash2, MapPin, Save } from "lucide-react";
import { getAuth, useAuth } from "../../lib/auth";
import { getCatalog, type CatalogPlace } from "../../lib/catalog";
import { getTrip, saveTrip, type CloudDay } from "../../lib/account";
import { useCloud, refreshCloud } from "../../lib/cloud";
import { catalogPoint } from "../../shared/features/catalogData";
import { PointMap } from "../../shared/features/PointMap";
import {
  FeaturePage,
  EmptyState,
  PointDetails,
} from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import type { MapPoint } from "../../shared/features/data";
import { kk, format } from "../../shared/i18n";
import { DeviceRoutePlanner } from "./DeviceRoutePlanner";
export function RoutePlannerPage() {
  const [params] = useSearchParams();
  return params.get("mode") === "device" || params.has("draft") ? (
    <DeviceRoutePlanner />
  ) : (
    <CloudPlanner />
  );
}
function CloudPlanner() {
  const auth = useAuth(),
    cloud = useCloud(),
    [params, setParams] = useSearchParams();
  const uid = auth.session?.user.id,
    tripId = params.get("trip");
  const [formOwner, setFormOwner] = useState<string>(),
    [title, setTitle] = useState(""),
    [country, setCountry] = useState(""),
    [city, setCity] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [version, setVersion] = useState(1),
    [days, setDays] = useState<CloudDay[]>([{ stops: [] }]),
    [day, setDay] = useState(0),
    [choice, setChoice] = useState(""),
    [active, setActive] = useState<string>(),
    [selected, setSelected] = useState<MapPoint | null>(null),
    [catalog, setCatalog] = useState<CatalogPlace[]>([]),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const savedId = useRef<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    void getCatalog({}, control.signal)
      .then(setCatalog)
      .catch(() => {
        if (!control.signal.aborted) setError(kk.catalog.unavailable);
      });
    return () => control.abort();
  }, [attempt]);
  useEffect(() => {
    let alive = true;
    setFormOwner(uid);
    setTitle("");
    setCountry("");
    setCity("");
    setStart("");
    setEnd("");
    setVersion(1);
    setDays([{ stops: [] }]);
    setDay(0);
    setChoice("");
    setActive(undefined);
    setSelected(null);
    setError("");
    setSaved(false);
    setLoading(Boolean(uid && tripId));
    if (uid && tripId)
      void getTrip(tripId)
        .then((t) => {
          if (alive) {
            setTitle(t.title);
            setCountry(t.destination_country ?? "");
            setCity(t.destination_city ?? "");
            setStart(t.start_date ?? "");
            setEnd(t.end_date ?? "");
            setDays(t.days);
            setVersion(t.version);
            setSaved(savedId.current === t.id);
          }
        })
        .catch((e) => {
          if (alive) setError(e.message);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    return () => {
      alive = false;
    };
  }, [uid, tripId, attempt]);
  const current = days[day] ?? days[0],
    points = useMemo(
      () =>
        current.stops
          .map((s) => catalog.find((p) => p.id === s.place_id))
          .filter((p): p is CatalogPlace => Boolean(p))
          .map(catalogPoint),
      [current, catalog],
    );
  function update(stops: CloudDay["stops"]) {
    setDays((rows) => rows.map((d, i) => (i === day ? { ...d, stops } : d)));
    setSaved(false);
  }
  function move(index: number, by: number) {
    const rows = [...current.stops],
      other = index + by;
    if (other < 0 || other >= rows.length) return;
    [rows[index], rows[other]] = [rows[other], rows[index]];
    update(rows);
  }
  async function persist() {
    if (pending.current || !uid) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const result = await saveTrip(
        {
          title: title.trim(),
          days,
          destination_country: country.trim() || undefined,
          destination_city: city.trim() || undefined,
          start_date: start || undefined,
          end_date: end || undefined,
        },
        tripId ?? undefined,
        version,
      );
      if (uid === getAuth().session?.user.id) {
        setVersion(result.version);
        await refreshCloud();
        if (uid !== getAuth().session?.user.id) return;
        savedId.current = result.id;
        if (!tripId) setParams({ trip: result.id }, { replace: true });
        setSaved(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : kk.account.cloudError);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <FeaturePage
      title={kk.nav.routePlanner}
      subtitle={kk.featurePages.routeSubtitle}
      actions={
        <Link className="feature-text-button" to="/route-planner?mode=device">
          {kk.account.devicePlanner}
        </Link>
      }
    >
      {!auth.session ? (
        <AccountRequired />
      ) : formOwner !== uid || loading ? (
        <p role="status">{kk.account.loading}</p>
      ) : (
        <>
          <div className="feature-toolbar">
            <label className="feature-filter">
              {kk.account.myTrips}
              <select
                aria-label={kk.account.myTrips}
                value={tripId ?? ""}
                onChange={(e) =>
                  setParams(e.target.value ? { trip: e.target.value } : {})
                }
              >
                <option value="">{kk.account.newTrip}</option>
                {cloud.trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button secondary"
              onClick={() => {
                setParams({});
                setAttempt((n) => n + 1);
              }}
            >
              {kk.account.newTrip}
            </button>
          </div>
          <div className="feature-route-toolbar">
            <label>
              {kk.featurePages.routeTitle}
              <input
                aria-label={kk.featurePages.routeTitle}
                maxLength={80}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSaved(false);
                }}
                placeholder={kk.featurePages.routeTitlePlaceholder}
              />
            </label>
            <button
              className="button primary"
              disabled={
                busy ||
                !title.trim() ||
                !days.some((d) => d.stops.length || d.event_stops?.length)
              }
              onClick={() => void persist()}
            >
              <Save size={16} />
              {busy ? kk.account.syncing : kk.account.saveTrip}
            </button>
          </div>
          <div className="feature-toolbar">
            <label className="feature-filter">
              {kk.account.tripCountry}
              <input
                maxLength={100}
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <label className="feature-filter">
              {kk.account.tripCity}
              <input
                maxLength={200}
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <label className="feature-filter">
              {kk.account.startDate}
              <input
                type="date"
                min="2000-01-01"
                max={end || "2100-12-31"}
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <label className="feature-filter">
              {kk.account.endDate}
              <input
                type="date"
                min={start || "2000-01-01"}
                max="2100-12-31"
                value={end}
                onChange={(e) => {
                  setEnd(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
          </div>
          {saved && (
            <p className="feature-success" role="status">
              {kk.account.tripSaved}
            </p>
          )}
          {error && (
            <p className="feature-error" role="alert">
              {error}
              <button
                className="feature-text-button"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {kk.account.retry}
              </button>
            </p>
          )}
          <div className="feature-planner-layout">
            <section className="feature-itinerary">
              <div className="feature-day-tabs">
                {days.map((_, i) => (
                  <button
                    key={i}
                    aria-pressed={day === i}
                    onClick={() => setDay(i)}
                  >
                    {format(kk.featurePages.day, { day: i + 1 })}
                  </button>
                ))}
                <button
                  aria-label={kk.featurePages.addDay}
                  disabled={days.length >= 14 || busy}
                  onClick={() => {
                    setDays([...days, { stops: [] }]);
                    setDay(days.length);
                    setSaved(false);
                  }}
                >
                  <Plus size={17} />
                </button>
              </div>
              <div className="feature-stop-picker">
                <select
                  aria-label={kk.featurePages.choosePlace}
                  value={choice}
                  onChange={(e) => setChoice(e.target.value)}
                >
                  <option value="">{kk.featurePages.choosePlace}</option>
                  {catalog.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={current.stops.some((s) => s.place_id === p.id)}
                    >
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  className="button primary"
                  disabled={
                    !choice ||
                    busy ||
                    current.stops.length + (current.event_stops?.length ?? 0) >=
                      50 ||
                    current.stops.some((s) => s.place_id === choice)
                  }
                  onClick={() => {
                    update([...current.stops, { place_id: choice }]);
                    setActive("place:" + choice);
                    setChoice("");
                  }}
                >
                  <Plus size={16} />
                  {kk.featurePages.addPlace}
                </button>
              </div>
              <TripEventStops
                stops={current.event_stops ?? []}
                busy={busy}
                onRemove={(id) => {
                  setDays((rows) =>
                    rows.map((d, i) =>
                      i === day
                        ? {
                            ...d,
                            event_stops: (d.event_stops ?? []).filter(
                              (s) => s.event_id !== id,
                            ),
                          }
                        : d,
                    ),
                  );
                  setSaved(false);
                }}
              />
              {current.stops.length ? (
                <ol className="feature-stop-list">
                  {current.stops.map((stop, i) => {
                    const place = catalog.find((p) => p.id === stop.place_id),
                      point = place ? catalogPoint(place) : null,
                      name = place?.name ?? kk.account.unavailablePlace;
                    return (
                      <li
                        key={stop.place_id}
                        className={active === point?.id ? "active" : ""}
                      >
                        <span className="feature-stop-number">{i + 1}</span>
                        <button
                          className="feature-stop-main"
                          disabled={!point}
                          onClick={() => setActive(point!.id)}
                        >
                          {point?.image ? (
                            <img src={point.image} alt={name} />
                          ) : (
                            <MapPin size={22} />
                          )}
                          <span>
                            <strong>{name}</strong>
                            <small>{place?.country}</small>
                          </span>
                        </button>
                        <div className="feature-stop-actions">
                          <button
                            disabled={i === 0 || busy}
                            aria-label={format(kk.featurePages.up, { name })}
                            onClick={() => move(i, -1)}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            disabled={i === current.stops.length - 1 || busy}
                            aria-label={format(kk.featurePages.down, { name })}
                            onClick={() => move(i, 1)}
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            disabled={busy}
                            aria-label={format(kk.featurePages.removeStop, {
                              name,
                            })}
                            onClick={() =>
                              update(current.stops.filter((_, n) => n !== i))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <EmptyState title={kk.featurePages.emptyDay} />
              )}
              <button
                className="feature-text-button danger"
                disabled={days.length === 1 || busy}
                onClick={() => {
                  setDays(days.filter((_, i) => i !== day));
                  setDay(0);
                  setSaved(false);
                }}
              >
                <Trash2 size={14} />
                {kk.featurePages.removeDay}
              </button>
            </section>
            <div className="feature-map-panel">
              <PointMap
                points={points}
                activeId={active}
                onSelect={(p) => setActive(p.id)}
                onDetails={setSelected}
                line
                numbered={points.length === current.stops.length}
              />
            </div>
          </div>
        </>
      )}
      <PointDetails point={selected} onClose={() => setSelected(null)} />
    </FeaturePage>
  );
}
