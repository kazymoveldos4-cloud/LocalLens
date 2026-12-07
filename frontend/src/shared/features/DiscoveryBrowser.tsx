import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { getCatalogPlace, type CatalogPlace } from "../../lib/catalog";
import { kk } from "../i18n";
import type { Region } from "../data/destinations";
import { RegionFilters } from "../ui/RegionFilters";
import type { MapPoint } from "./data";
import { catalogPoint, catalogRegion } from "./catalogData";
import { usePlacesCatalog } from "./usePlacesCatalog";
import {
  FeaturePage,
  PointCard,
  PointDetails,
  EmptyState,
  DetailDialog,
} from "./FeatureUI";
import { PointMap } from "./PointMap";
export function DiscoveryBrowser({ gems = false }: { gems?: boolean }) {
  const [query, setQuery] = useState(""),
    [region, setRegion] = useState<Region>("all"),
    [country, setCountry] = useState("all"),
    [category, setCategory] = useState("all"),
    [activeId, setActiveId] = useState(""),
    [mode, setMode] = useState<"keyboard" | "pointer">("pointer");
  const catalog = usePlacesCatalog(gems, {
    q: query,
    country: country === "all" ? undefined : country,
    category_id: category === "all" ? undefined : category,
  });
  const [selected, setSelected] = useState<MapPoint | null>(null),
    [detailLoading, setDetailLoading] = useState(false),
    [detailError, setDetailError] = useState(false);
  const detailRequest = useRef<AbortController | null>(null),
    list = useRef<HTMLElement>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);
  const points = useMemo(
    () =>
      catalog.loading || catalog.error
        ? []
        : catalog.places
            .filter((p) => region === "all" || catalogRegion(p) === region)
            .map(catalogPoint),
    [catalog.places, catalog.loading, catalog.error, region],
  );
  const active = points.find((p) => p.id === activeId) ?? points[0];
  useEffect(() => {
    const box = list.current,
      card = box?.querySelector<HTMLElement>(".feature-point-card.active");
    if (!box || !card || box.scrollHeight <= box.clientHeight) return;
    const outer = box.getBoundingClientRect(),
      inner = card.getBoundingClientRect();
    if (inner.top < outer.top || inner.bottom > outer.bottom)
      box.scrollTo({
        top: box.scrollTop + inner.top - outer.top,
        behavior:
          mode === "keyboard" ||
          matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
      });
  }, [active?.id, mode]);
  const choose = (p: MapPoint, keyboard: boolean) => {
    setMode(keyboard ? "keyboard" : "pointer");
    setActiveId(p.id);
  };
  const close = () => {
    detailRequest.current?.abort();
    setSelected(null);
    setDetailLoading(false);
    setDetailError(false);
  };
  async function open(point: MapPoint) {
    const row = catalog.places.find((p) => "place:" + p.id === point.id);
    if (!row) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelected(null);
    setDetailLoading(true);
    setDetailError(false);
    try {
      const loaded: CatalogPlace = await getCatalogPlace(
        row.id,
        controller.signal,
      );
      if (!controller.signal.aborted) setSelected(catalogPoint(loaded));
    } catch {
      if (!controller.signal.aborted) setDetailError(true);
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  }
  const clear = () => {
    setQuery("");
    setRegion("all");
    setCountry("all");
    setCategory("all");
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
        {!gems && (
          <RegionFilters
            value={region}
            onChange={(r) => {
              setMode("keyboard");
              setRegion(r);
            }}
          />
        )}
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
            {catalog.countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="feature-filter">
          {kk.featurePages.category}
          <select
            aria-label={kk.featurePages.category}
            value={category}
            onChange={(e) => {
              setMode("keyboard");
              setCategory(e.target.value);
            }}
          >
            <option value="all">{kk.catalog.categoryAll}</option>
            {catalog.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {gems && (
        <span className="feature-tag" title={kk.catalog.gemsNotice}>
          {kk.featurePages.editorial}
        </span>
      )}
      <div className="feature-discovery-layout">
        <section
          ref={list}
          className="feature-place-list"
          aria-label={kk.featurePages.list}
          aria-busy={catalog.loading}
        >
          {catalog.loading ? (
            <EmptyState title={kk.catalog.loading} />
          ) : catalog.error ? (
            <EmptyState
              title={catalog.error}
              action={
                <button className="button secondary" onClick={catalog.retry}>
                  {kk.featurePages.retry}
                </button>
              }
            />
          ) : points.length ? (
            points.map((p) => (
              <PointCard
                key={p.id}
                point={p}
                active={active?.id === p.id}
                onSelect={choose}
                onDetails={(p) => void open(p)}
              />
            ))
          ) : (
            <EmptyState
              action={
                <button className="button secondary" onClick={clear}>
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
            onDetails={(p) => void open(p)}
            mode={mode}
          />
        </div>
      </div>
      <p className="feature-device-note">{kk.account.savedCloud}</p>
      {(detailLoading || detailError) && (
        <DetailDialog title={kk.featurePages.details} onClose={close}>
          <div className="feature-detail-body">
            <EmptyState
              title={
                detailLoading ? kk.catalog.loading : kk.catalog.detailsError
              }
            />
          </div>
        </DetailDialog>
      )}
      <PointDetails point={selected} onClose={close} />
    </FeaturePage>
  );
}
