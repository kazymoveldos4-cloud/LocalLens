import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { kk, userError } from "../../shared/i18n";
import { getAuth, useAuth } from "../../lib/auth";
import { apiBaseUrl } from "../../lib/api";
import {
  categories,
  searchEvents,
  eventDetail,
  type EventFilters,
  type EventsPage as Result,
  type TravelEvent,
} from "../../lib/events";
import { FeaturePage, EmptyState } from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import { PointMap } from "../../shared/features/PointMap";
import type { MapPoint } from "../../shared/features/data";
import { EventCard } from "./EventCard";
import { EventDetails } from "./EventDetails";
import { eventPoint } from "./presentation";
import { useEventLibrary } from "./useEventLibrary";
import "./events.css";
const w = kk.events6;
const initial: EventFilters = {
  q: "",
  country: "",
  city: "",
  start: "",
  end: "",
  category: "",
  currency: "",
  max_price: "",
  free_only: false,
  sort: "date",
  page: 0,
};
export function EventsPage() {
  const auth = useAuth();
  return auth.session ? (
    <Workspace key={auth.session.user.id} owner={auth.session.user.id} />
  ) : (
    <FeaturePage title={kk.nav.events}>
      <AccountRequired />
    </FeaturePage>
  );
}
function Workspace({ owner }: { owner: string }) {
  const library = useEventLibrary(),
    [params, setParams] = useSearchParams(),
    [filters, setFilters] = useState(initial),
    [provider, setProvider] = useState("ticketmaster"),
    [result, setResult] = useState<Result | null>(null),
    [selected, setSelected] = useState<TravelEvent | null>(null),
    [active, setActive] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [refresh, setRefresh] = useState(false);
  const id = params.get("event");
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    setResult(null);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const status = await fetch(apiBaseUrl + "/api/top-events/status", {
            signal: c.signal,
          }).then((r) => r.json());
          if (!status.configured) throw new Error(w.unavailable);
          if (c.signal.aborted) return;
          setProvider(status.provider === "catalog" ? "catalog" : status.provider === "seatgeek" ? "seatgeek" : "ticketmaster");
          const supportedFilters = status.provider === "seatgeek"
            ? { ...filters, currency: "", max_price: "", free_only: false }
            : filters;
          const rows = await searchEvents(supportedFilters, c.signal, refresh);
          if (!c.signal.aborted && getAuth().session?.user.id === owner)
            setResult(rows);
        } catch (e) {
          if (!c.signal.aborted)
            setError(
              e instanceof Error && e.message === w.unavailable
                ? e.message
                : userError(e),
            );
        } finally {
          if (!c.signal.aborted) setBusy(false);
        }
      })();
    }, 350);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [filters, attempt, owner, refresh]);
  useEffect(() => {
    const c = new AbortController();
    setSelected(null);
    if (!id) return () => c.abort();
    const known = result?.events.find((e) => e.id === id);
    if (known) {
      setSelected(known);
      return () => c.abort();
    }
    void eventDetail(id, c.signal)
      .then((e) => {
        if (!c.signal.aborted) setSelected(e);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(userError(e));
      });
    return () => c.abort();
  }, [id, result]);
  function change<K extends keyof EventFilters>(
    key: K,
    value: EventFilters[K],
  ) {
    setRefresh(false);
    setFilters((f) => ({ ...f, [key]: value, page: 0 }));
  }
  function open(e: TravelEvent) {
    setParams({ event: e.id });
  }
  const points = (result?.events ?? [])
    .map(eventPoint)
    .filter((p): p is MapPoint => p !== null);
  if (selected)
    return (
      <>
        <EventDetails
          event={selected}
          onBack={() => setParams({})}
          onSave={() => void library.toggle(selected)}
          saved={library.rows.some((r) => r.event_id === selected.id)}
          busy={library.loading || library.pending.includes(selected.id)}
        />
        {library.error && (
          <p className="feature-error" role="alert">
            {library.error}
          </p>
        )}
      </>
    );
  return (
    <FeaturePage
      title={kk.nav.events}
      subtitle={w.subtitle}
      actions={
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            setRefresh(true);
            setAttempt((n) => n + 1);
          }}
        >
          {w.refresh}
        </button>
      }
    >
      <div className="events-filters">
        <label>
          {w.search}
          <input
            type="search"
            maxLength={120}
            value={filters.q}
            onChange={(e) => change("q", e.target.value)}
          />
        </label>
        <label>
          {w.country}
          <select
            aria-label={w.country}
            value={filters.country}
            onChange={(e) => change("country", e.target.value)}
          >
            <option value="">{w.all}</option>
            {Object.entries(w.countries).map(([code, name]) => (
              <option value={code} key={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {w.city}
          <input
            maxLength={100}
            value={filters.city}
            onChange={(e) => change("city", e.target.value)}
          />
        </label>
        <label>
          {w.from}
          <input
            type="date"
            value={filters.start}
            max={filters.end || undefined}
            onChange={(e) => change("start", e.target.value)}
          />
        </label>
        <label>
          {w.to}
          <input
            type="date"
            value={filters.end}
            min={filters.start || undefined}
            onChange={(e) => change("end", e.target.value)}
          />
        </label>
        <label>
          {w.category}
          <select
            aria-label={w.category}
            value={filters.category}
            onChange={(e) => change("category", e.target.value)}
          >
            <option value="">{w.all}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {w.categories[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {w.currency}
          <select
            aria-label={w.currency}
            disabled={provider === "seatgeek"}
            value={filters.currency}
            onChange={(e) => {
              change("currency", e.target.value);
              if (!e.target.value) change("max_price", "");
            }}
          >
            <option value="">{w.all}</option>
            {[
              "USD",
              "EUR",
              "GBP",
              "CAD",
              "AUD",
              "JPY",
              "CHF",
              "KRW",
              "TRY",
            ].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          {w.price}
          <input
            type="number"
            min={0}
            max={1000000}
            step="0.01"
            disabled={provider === "seatgeek" || !filters.currency}
            value={filters.max_price}
            onChange={(e) => change("max_price", e.target.value)}
          />
        </label>
        <label>
          {w.sort}
          <select
            aria-label={w.sort}
            value={filters.sort}
            onChange={(e) => change("sort", e.target.value)}
          >
            <option value="date">{w.dateSort}</option>
            <option value="relevance">{w.relevance}</option>
          </select>
        </label>
        <label className="events-free">
          <input
            type="checkbox"
            disabled={provider === "seatgeek"}
            checked={provider === "seatgeek" ? false : filters.free_only}
            onChange={(e) => change("free_only", e.target.checked)}
          />
          {w.free}
        </label>
      </div>
      <small className="feature-muted">{provider === "catalog" ? w.catalogCoverage : provider === "seatgeek" ? w.seatgeekCoverage : w.coverage}</small>
      {filters.free_only && <p className="feature-notice">{w.freeHint}</p>}
      {result?.filtered_on_page && (
        <p className="feature-notice">{w.filtered}</p>
      )}
      {error && (
        <div className="feature-error" role="alert">
          <p>{error}</p>
          <button
            className="button secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {w.retry}
          </button>
        </div>
      )}
      {library.error && (
        <p className="feature-error" role="alert">
          {library.error}
        </p>
      )}
      {busy ? (
        <div
          className="feature-event-grid"
          role="status"
          aria-label={w.loading}
        >
          {[1, 2, 3].map((i) => (
            <div key={i} className="events-skeleton" />
          ))}
        </div>
      ) : result?.events.length ? (
        <>
          <div className="feature-event-grid">
            {result.events.map((e) => (
              <div
                key={e.id}
                className={active === "event:" + e.id ? "events-active" : ""}
              >
                <EventCard
                  event={e}
                  onOpen={() => open(e)}
                  onSave={() => void library.toggle(e)}
                  saved={library.rows.some((r) => r.event_id === e.id)}
                  busy={library.loading || library.pending.includes(e.id)}
                />
                {e.latitude !== null && e.longitude !== null && (
                  <button
                    className="feature-text-button"
                    onClick={() => setActive("event:" + e.id)}
                  >
                    {kk.guide4.map}
                  </button>
                )}
              </div>
            ))}
          </div>
          {points.length > 0 && (
            <div className="feature-result-map">
              <PointMap
                points={points}
                activeId={active}
                onSelect={(p) => setActive(p.id)}
                onDetails={(p) => {
                  const e = result.events.find((e) => "event:" + e.id === p.id);
                  if (e) open(e);
                }}
              />
            </div>
          )}
        </>
      ) : (
        !error && <EmptyState title={w.empty} />
      )}
      {result && (
        <div className="events-pagination">
          <button
            className="button secondary"
            disabled={busy || filters.page === 0}
            onClick={() => {
              setRefresh(false);
              setFilters((f) => ({ ...f, page: f.page - 1 }));
            }}
          >
            {w.previous}
          </button>
          <span>
            {w.page} {result.page + 1} / {Math.max(1, result.total_pages)}{" "}
            {result.cached && " · " + w.cached}
          </span>
          <button
            className="button secondary"
            disabled={busy || filters.page + 1 >= result.total_pages}
            onClick={() => {
              setRefresh(false);
              setFilters((f) => ({ ...f, page: f.page + 1 }));
            }}
          >
            {w.next}
          </button>
        </div>
      )}
      <small className="feature-muted">
        {w.source} · {w.privacy}
      </small>
    </FeaturePage>
  );
}
