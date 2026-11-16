import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { kk } from "../i18n";
import {
  filterDestinations,
  type Interest,
  type Region,
  type DestinationId,
} from "../data/destinations";
import { RegionFilters } from "../ui/RegionFilters";
import { worldPoints, type MapPoint } from "./data";
import {
  FeaturePage,
  PointCard,
  PointDetails,
  EmptyState,
  DeviceNotice,
} from "./FeatureUI";
import { PointMap } from "./PointMap";
export function DiscoveryBrowser({ gems = false }: { gems?: boolean }) {
  const [query, setQuery] = useState(""),
    [region, setRegion] = useState<Region>("all"),
    [country, setCountry] = useState("all"),
    [category, setCategory] = useState<Interest | "all">("all"),
    [activeId, setActiveId] = useState("bali"),
    [selected, setSelected] = useState<MapPoint | null>(null),
    [mode, setMode] = useState<"keyboard" | "pointer">("pointer");
  const allowed: readonly DestinationId[] = gems
    ? ["cappadocia", "lofoten", "lauterbrunnen", "bali", "vik"]
    : worldPoints.map((p) => p.id as DestinationId);
  const countries = [
    ...new Set(
      worldPoints
        .filter((p) => allowed.includes(p.id as DestinationId))
        .map((p) => p.country!),
    ),
  ];
  const points = useMemo(
    () =>
      filterDestinations(query, region)
        .filter(
          (d) =>
            allowed.includes(d.id) &&
            (category === "all" || d.interests.includes(category)),
        )
        .map((d) => worldPoints.find((p) => p.id === d.id)!)
        .filter((p) => country === "all" || p.country === country),
    [query, region, country, category, gems],
  );
  const active = points.find((p) => p.id === activeId) ?? points[0];
  const choose = (p: MapPoint, keyboard: boolean) => {
    setMode(keyboard ? "keyboard" : "pointer");
    setActiveId(p.id);
  };
  return (
    <FeaturePage
      title={gems ? kk.nav.hiddenGems : kk.nav.explore}
      subtitle={
        gems ? kk.featurePages.gemsSubtitle : kk.featurePages.exploreSubtitle
      }
    >
      <div className="feature-toolbar">
        <label className="feature-search">
          <Search size={18} />
          <input
            aria-label={kk.featurePages.search}
            value={query}
            onChange={(e) => {
              setMode("keyboard");
              setQuery(e.target.value);
            }}
            placeholder={kk.featurePages.search}
            maxLength={100}
          />
        </label>
        {gems ? (
          <label className="feature-filter">
            {kk.featurePages.country}
            <select
              aria-label={kk.featurePages.country}
              value={country}
              onChange={(e) => {
                setMode("keyboard");
                setCountry(e.target.value);
              }}
            >
              <option value="all">{kk.featurePages.all}</option>
              {countries.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        ) : (
          <RegionFilters
            value={region}
            onChange={(r) => {
              setMode("keyboard");
              setRegion(r);
            }}
          />
        )}
        <label className="feature-filter">
          {kk.featurePages.category}
          <select
            aria-label={kk.featurePages.category}
            value={category}
            onChange={(e) => {
              setMode("keyboard");
              setCategory(e.target.value as Interest | "all");
            }}
          >
            {Object.entries(kk.featurePages.interests).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {gems && <span className="feature-tag">{kk.featurePages.editorial}</span>}
      <div className="feature-discovery-layout">
        <section
          className="feature-place-list"
          aria-label={kk.featurePages.list}
        >
          {points.length ? (
            points.map((p) => (
              <PointCard
                key={p.id}
                point={p}
                active={active?.id === p.id}
                onSelect={choose}
                onDetails={setSelected}
              />
            ))
          ) : (
            <EmptyState
              action={
                <button
                  className="button secondary"
                  onClick={() => {
                    setQuery("");
                    setRegion("all");
                    setCountry("all");
                    setCategory("all");
                  }}
                >
                  {kk.featurePages.clearFilters}
                </button>
              }
            />
          )}
        </section>
        <div className="feature-map-panel">
          <PointMap
            points={points}
            activeId={active?.id}
            onSelect={choose}
            onDetails={setSelected}
            mode={mode}
          />
        </div>
      </div>
      <DeviceNotice />
      <PointDetails point={selected} onClose={() => setSelected(null)} />
    </FeaturePage>
  );
}
