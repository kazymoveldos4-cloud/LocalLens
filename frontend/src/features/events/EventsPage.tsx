import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { kk } from "../../shared/i18n";
import { demoEvents, type EventCategory } from "../../shared/features/data";
import {
  FeaturePage,
  EmptyState,
  DeviceNotice,
} from "../../shared/features/FeatureUI";
import { EventCard } from "./EventCard";
import { EventDetails } from "./EventDetails";
export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const [country, setCountry] = useState("all"),
    [category, setCategory] = useState<EventCategory | "all">("all"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const selected = demoEvents.find((e) => e.id === params.get("event"));
  if (selected)
    return <EventDetails event={selected} onBack={() => setParams({})} />;
  const countries = [
    ...new Set(
      demoEvents.map((e) => kk.featurePages.eventRecords[e.id].country),
    ),
  ];
  const items = demoEvents.filter(
    (e) =>
      (country === "all" ||
        kk.featurePages.eventRecords[e.id].country === country) &&
      (category === "all" || e.categories.includes(category)) &&
      !from &&
      !to,
  );
  return (
    <FeaturePage
      title={kk.nav.events}
      subtitle={kk.featurePages.eventsSubtitle}
    >
      <p className="feature-notice">{kk.featurePages.eventNotice}</p>
      <div className="feature-toolbar">
        <div className="feature-tabs" aria-label={kk.featurePages.category}>
          {Object.entries(kk.featurePages.eventCategories).map(
            ([key, title]) => (
              <button
                key={key}
                aria-pressed={category === key}
                onClick={() => setCategory(key as EventCategory | "all")}
              >
                {title}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="feature-toolbar">
        <label className="feature-filter">
          {kk.featurePages.country}
          <select
            aria-label={kk.featurePages.country}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="all">{kk.featurePages.all}</option>
            {countries.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="feature-filter">
          {kk.featurePages.dateFrom}
          <input
            aria-label={kk.featurePages.dateFrom}
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="feature-filter">
          {kk.featurePages.dateTo}
          <input
            aria-label={kk.featurePages.dateTo}
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      {(from || to) && (
        <p className="feature-muted">{kk.featurePages.dateHint}</p>
      )}
      {items.length ? (
        <div className="feature-event-grid">
          {items.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onOpen={() => setParams({ event: event.id })}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          action={
            <button
              className="button secondary"
              onClick={() => {
                setCountry("all");
                setCategory("all");
                setFrom("");
                setTo("");
              }}
            >
              {kk.featurePages.clearFilters}
            </button>
          }
        />
      )}
      <DeviceNotice />
    </FeaturePage>
  );
}
