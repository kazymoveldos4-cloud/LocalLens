import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, ArrowUp, ArrowDown, Trash2, MapPin, Save } from "lucide-react";
import { kk, format, number, placeName } from "../../shared/i18n";
import { aiRequest, type RouteResult } from "../../lib/ai";
import { AIConsent, useAIAction } from "../../shared/components/AiControls";
import { worldPoints, type MapPoint } from "../../shared/features/data";
import {
  getLibrary,
  saveRoute,
  type DayPlan,
} from "../../shared/features/library";
import {
  FeaturePage,
  EmptyState,
  DeviceNotice,
  PointDetails,
} from "../../shared/features/FeatureUI";
import { PointMap } from "../../shared/features/PointMap";
import { useCatalog, useService } from "../../shared/features/useService";
import { ServicePanel } from "../../shared/features/ServicePanel";
const id = () => crypto.randomUUID();
const signature = (points: MapPoint[]) => points.map((p) => p.id).join("|");
type Calculation = RouteResult & { dayId: string; signature: string };
export function DeviceRoutePlanner() {
  const [params] = useSearchParams();
  const initial = getLibrary().data.routes.find(
    (r) => r.id === params.get("draft"),
  );
  const [routeId] = useState(() => initial?.id ?? id());
  const [title, setTitle] = useState(initial?.title ?? "");
  const [days, setDays] = useState<DayPlan[]>(() =>
    initial
      ? JSON.parse(JSON.stringify(initial.days))
      : [{ id: id(), stops: [] }],
  );
  const [dayId, setDayId] = useState(days[0].id);
  const [choice, setChoice] = useState("");
  const [activePoint, setActivePoint] = useState<string>();
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const [explain, setExplain] = useState(false),
    [consent, setConsent] = useState(false),
    [saved, setSaved] = useState(false);
  const service = useService(),
    catalog = useCatalog(),
    action = useAIAction<Calculation>();
  const current = days.find((d) => d.id === dayId) ?? days[0];
  const allPoints = useMemo(
    () => [...worldPoints, ...catalog.points],
    [catalog.points],
  );
  const canCalculate =
    current.stops.length >= 2 &&
    current.stops.every((p) => p.backendId) &&
    new Set(current.stops.map((p) => p.backendId)).size ===
      current.stops.length;
  const update = (stops: MapPoint[]) => {
    setDays((rows) =>
      rows.map((d) => (d.id === current.id ? { ...d, stops } : d)),
    );
    setSaved(false);
  };
  const move = (index: number, by: number) => {
    const next = [...current.stops];
    const other = index + by;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other], next[index]];
    update(next);
  };
  const result = action.result;
  const resultDay = result
    ? days.find((d) => d.id === result.dayId)
    : undefined;
  const applied = Boolean(
    result &&
    resultDay &&
    resultDay.stops.map((p) => p.backendId).join("|") ===
      result.stops.map((p) => p.id).join("|"),
  );
  const applicable = Boolean(
    result &&
    resultDay &&
    signature(resultDay.stops) === result.signature &&
    result.stops.length === resultDay.stops.length &&
    result.stops.every((p) =>
      resultDay.stops.some((s) => s.backendId === p.id),
    ),
  );
  return (
    <FeaturePage
      title={kk.nav.routePlanner}
      subtitle={kk.featurePages.routeSubtitle}
    >
      <div className="feature-route-toolbar">
        <label>
          {kk.featurePages.routeTitle}
          <input
            aria-label={kk.featurePages.routeTitle}
            maxLength={80}
            value={title}
            placeholder={kk.featurePages.routeTitlePlaceholder}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <button
          className="button primary"
          disabled={!title.trim() || !days.some((d) => d.stops.length)}
          onClick={() =>
            setSaved(saveRoute({ id: routeId, title: title.trim(), days }))
          }
        >
          <Save size={16} />
          {kk.featurePages.saveRoute}
        </button>
      </div>
      <DeviceNotice />
      {saved && (
        <p className="feature-success" role="status">
          {kk.featurePages.routeSaved}
        </p>
      )}
      <div className="feature-planner-layout">
        <section className="feature-itinerary">
          <div className="feature-day-tabs">
            {days.map((day, index) => (
              <button
                key={day.id}
                aria-pressed={current.id === day.id}
                onClick={() => setDayId(day.id)}
              >
                {format(kk.featurePages.day, { day: index + 1 })}
              </button>
            ))}
            <button
              aria-label={kk.featurePages.addDay}
              title={
                days.length >= 14
                  ? kk.featurePages.maxDays
                  : kk.featurePages.addDay
              }
              disabled={days.length >= 14}
              onClick={() => {
                const next = { id: id(), stops: [] };
                setDays([...days, next]);
                setDayId(next.id);
                setSaved(false);
              }}
            >
              <Plus size={17} />
            </button>
          </div>
          <div className="feature-stop-picker">
            <label className="visually-hidden" htmlFor="route-place-picker">
              {kk.featurePages.choosePlace}
            </label>
            <select
              id="route-place-picker"
              aria-label={kk.featurePages.choosePlace}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">{kk.featurePages.choosePlace}</option>
              <optgroup label={kk.featurePages.catalogWorld}>
                {worldPoints.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    disabled={current.stops.some((s) => s.id === p.id)}
                  >
                    {p.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label={kk.featurePages.catalogAPI}>
                {catalog.points.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    disabled={current.stops.some((s) => s.id === p.id)}
                  >
                    {p.label}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              className="button primary"
              disabled={
                !choice ||
                current.stops.some((p) => p.id === choice) ||
                current.stops.length >= 50
              }
              onClick={() => {
                const point = allPoints.find((p) => p.id === choice);
                if (point) {
                  update([...current.stops, point]);
                  setActivePoint(point.id);
                  setChoice("");
                }
              }}
            >
              <Plus size={16} />
              {kk.featurePages.addPlace}
            </button>
          </div>
          {catalog.error && (
            <p className="feature-error" role="alert">
              {kk.errors.catalog}
              <button onClick={catalog.retry}>{kk.featurePages.retry}</button>
            </p>
          )}
          {current.stops.length ? (
            <ol className="feature-stop-list">
              {current.stops.map((point, index) => (
                <li
                  key={point.id}
                  className={activePoint === point.id ? "active" : ""}
                >
                  <span className="feature-stop-number">{index + 1}</span>
                  <button
                    className="feature-stop-main"
                    onClick={() => setActivePoint(point.id)}
                  >
                    {point.image ? (
                      <img src={point.image} alt={point.label} />
                    ) : (
                      <MapPin size={22} />
                    )}
                    <span>
                      <strong>{point.label}</strong>
                      <small>{point.country}</small>
                    </span>
                  </button>
                  <div className="feature-stop-actions">
                    <button
                      aria-label={format(kk.featurePages.up, {
                        name: point.label,
                      })}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      aria-label={format(kk.featurePages.down, {
                        name: point.label,
                      })}
                      disabled={index === current.stops.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      aria-label={format(kk.featurePages.removeStop, {
                        name: point.label,
                      })}
                      onClick={() =>
                        update(current.stops.filter((p) => p.id !== point.id))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState title={kk.featurePages.emptyDay} />
          )}
          <button
            className="feature-text-button danger"
            disabled={days.length === 1}
            onClick={() => {
              const rest = days.filter((d) => d.id !== current.id);
              setDays(rest);
              setDayId(rest[0].id);
              setSaved(false);
            }}
          >
            <Trash2 size={14} />
            {kk.featurePages.removeDay}
          </button>
        </section>
        <div className="feature-map-panel">
          <PointMap
            points={current.stops}
            activeId={activePoint}
            onSelect={(p) => setActivePoint(p.id)}
            onDetails={setSelected}
            numbered
            line
          />
        </div>
      </div>
      <section className="feature-calculation">
        <ServicePanel service={service} />
        <div className="feature-inline-options">
          <label>
            <input
              type="checkbox"
              checked={explain}
              disabled={!service.configured}
              onChange={(e) => setExplain(e.target.checked)}
            />
            {kk.route.explain}
          </label>
          {explain && <AIConsent value={consent} onChange={setConsent} />}
        </div>
        {!canCalculate && (
          <p className="feature-muted">{kk.featurePages.routeAPIHint}</p>
        )}
        <button
          className="button secondary"
          disabled={
            !canCalculate ||
            !service.signedIn ||
            action.busy ||
            (explain && !consent)
          }
          onClick={() => {
            const captured = current;
            void action.run(async () => ({
              ...(await aiRequest<RouteResult>("route-planner/plan", {
                place_ids: captured.stops.map((p) => p.backendId),
                explain,
                external_processing_consent: consent,
              })),
              dayId: captured.id,
              signature: signature(captured.stops),
            }));
          }}
        >
          {action.busy ? kk.route.calculating : kk.featurePages.calculate}
        </button>
        {action.error && (
          <p className="feature-error" role="alert">
            {action.error}
          </p>
        )}
        {result && (
          <div className="feature-calculation-result" aria-live="polite">
            <h2>
              {format(kk.featurePages.computedDay, {
                day: days.findIndex((d) => d.id === result.dayId) + 1,
              })}
            </h2>
            <ol>
              {result.stops.map((p) => (
                <li key={p.id}>{placeName(p)}</li>
              ))}
            </ol>
            <strong>
              {format(kk.featurePages.distance, {
                distance: number(result.total_distance_km),
              })}
            </strong>
            <p>{kk.featurePages.lineNotice}</p>
            {result.explanation && <p>{result.explanation}</p>}
            {result.ai_warning && <p>{kk.route.fallback}</p>}
            <button
              className="button secondary"
              disabled={!applicable || applied}
              onClick={() => {
                if (!resultDay || !applicable) return;
                setDays((rows) =>
                  rows.map((day) =>
                    day.id === result.dayId
                      ? {
                          ...day,
                          stops: result.stops.map((p) =>
                            resultDay.stops.find((s) => s.backendId === p.id)!,
                          ),
                        }
                      : day,
                  ),
                );
                setSaved(false);
              }}
            >
              {applied
                ? kk.featurePages.orderApplied
                : kk.featurePages.applyOrder}
            </button>
            {!applicable && !applied && <p>{kk.featurePages.stalePlan}</p>}
          </div>
        )}
      </section>
      <PointDetails point={selected} onClose={() => setSelected(null)} />
    </FeaturePage>
  );
}
