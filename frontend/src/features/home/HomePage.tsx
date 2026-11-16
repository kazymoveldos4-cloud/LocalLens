import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowUpRight, MapPin } from "lucide-react";
import { kk } from "../../shared/i18n";
import {
  filterDestinations,
  type Destination,
  type Region,
  type Interest,
} from "../../shared/data/destinations";
import { DestinationDialog } from "../../shared/ui/DestinationDialog";
import coordinates from "../../shared/data/coordinates.json";
import { DiscoverHeader } from "./components/discover/DiscoverHeader";
import { RecommendationsPanel } from "./components/discover/RecommendationsPanel";
import { CompactAIGuide } from "./components/discover/CompactAIGuide";
import { FullScreenDiscoverMap } from "./components/discover/FullScreenDiscoverMap";
const MapCanvas = lazy(() => import("./components/discover/DiscoverMap"));
export function HomePage() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.getElementById("discover-search-slot")), []);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<Region>("all");
  const [interest, setInterest] = useState<Interest | "all">("all");
  const [activeId, setActiveId] = useState("bali");
  const [mode, setMode] = useState<"pointer" | "keyboard">("pointer");
  const [selected, setSelected] = useState<Destination | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const items = useMemo(
    () =>
      filterDestinations(query, region).filter(
        (d) => interest === "all" || d.interests.includes(interest),
      ),
    [query, region, interest],
  );
  const active = items.find((d) => d.id === activeId) ?? items[0] ?? null;
  const select = (d: Destination, keyboard = false) => {
    setMode(keyboard ? "keyboard" : "pointer");
    setActiveId(d.id);
  };
  const details = (d: Destination) => {
    setMode("keyboard");
    setActiveId(d.id);
    setSelected(d);
  };
  const header = (
    <DiscoverHeader
      query={query}
      onQuery={(value) => {
        setMode("keyboard");
        setQuery(value);
      }}
      region={region}
      onRegion={(value) => {
        setMode("keyboard");
        setRegion(value);
      }}
      interest={interest}
      onInterest={(value) => {
        setMode("keyboard");
        setInterest(value);
      }}
    />
  );
  return (
    <div className="map-first-home">
      {host && createPortal(header, host)}
      <section className="discover-banner" aria-label={kk.mapFirst.banner}>
        <div>
          <strong>{kk.mapFirst.banner}</strong>
          {active && (
            <span>
              <MapPin size={12} />
              {kk.discovery.destinations[active.id].city}
              <span aria-hidden="true"> · </span>
              {kk.discovery.destinations[active.id].country}
            </span>
          )}
        </div>
        <Link to="/route-planner">
          {kk.mapFirst.plan}
          <ArrowUpRight size={15} />
        </Link>
      </section>
      <div className="discover-columns">
        <section className="discover-map-panel" aria-label={kk.mapFirst.map}>
          <Suspense
            fallback={
              <div className="discover-map-fallback" role="status">
                {kk.mapFirst.loading}
              </div>
            }
          >
            <MapCanvas
              items={items}
              active={active}
              onSelect={select}
              onDetails={details}
              selectionMode={mode}
              onFullscreen={() => setFullscreen(true)}
            />
          </Suspense>
          <div className="discover-welcome">
            <h1>{kk.mapFirst.title}</h1>
            <p>
              {active
                ? kk.discovery.destinations[active.id].country
                : kk.mapFirst.empty}
            </p>
            <div>
              {["bali", "kyoto", "venice"]
                .map((id) => items.find((d) => d.id === id))
                .filter((d): d is Destination => Boolean(d))
                .map((d) => (
                  <button
                    key={d.id}
                    aria-pressed={active?.id === d.id}
                    onClick={(e) => select(d, e.detail === 0)}
                  >
                    {kk.discovery.destinations[d.id].city}
                  </button>
                ))}
            </div>
            {active && (
              <details className="discover-coordinate-source">
                <summary>{kk.mapFirst.source}</summary>
                <p>{kk.mapFirst.sourceNote}</p>
                <a
                  href={coordinates[active.id].source}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {kk.common.openSource}
                  <ArrowUpRight size={12} />
                </a>
              </details>
            )}
          </div>
          <CompactAIGuide />
        </section>
        <RecommendationsPanel
          items={items}
          active={active}
          onSelect={select}
          onDetails={details}
        />
      </div>
      <DestinationDialog
        destination={selected}
        onClose={() => setSelected(null)}
      />
      {fullscreen && (
        <FullScreenDiscoverMap
          items={items}
          active={active}
          onSelect={select}
          onDetails={details}
          onClose={() => setFullscreen(false)}
        />
      )}
    </div>
  );
}
