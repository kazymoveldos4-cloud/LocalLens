import { useEffect, useRef } from "react";
import {
  Search,
  X,
  SlidersHorizontal,
  Ellipsis,
  ArrowUpRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import { kk } from "../../../../shared/i18n";
import type { Region, Interest } from "../../../../shared/data/destinations";
import { BackendCatalog } from "../BackendCatalog";
import { QuickActions } from "../QuickActions";
export function DiscoverHeader({
  query,
  onQuery,
  region,
  onRegion,
  interest,
  onInterest,
}: {
  query: string;
  onQuery: (value: string) => void;
  region: Region;
  onRegion: (value: Region) => void;
  interest: Interest | "all";
  onInterest: (value: Interest | "all") => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menus = () =>
      Array.from(
        root.current?.querySelectorAll<HTMLDetailsElement>(
          ".discover-header-menu",
        ) ?? [],
      );
    const pointer = (e: PointerEvent) => {
      for (const menu of menus())
        if (!menu.contains(e.target as Node)) menu.open = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const open = menus().filter((m) => m.open);
      if (open.length) {
        e.preventDefault();
        for (const menu of open) menu.open = false;
        open[open.length - 1].querySelector<HTMLElement>("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <div ref={root} className="discover-header-content">
      <form
        className="discover-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          document.getElementById("discover-recommendation-content")?.focus();
        }}
      >
        <Search size={17} />
        <label htmlFor="discover-search-input" className="visually-hidden">
          {kk.mapFirst.search}
        </label>
        <input
          id="discover-search-input"
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={kk.mapFirst.search}
          maxLength={100}
        />
        {query && (
          <button
            type="button"
            aria-label={kk.discovery.clear}
            onClick={() => onQuery("")}
          >
            <X size={15} />
          </button>
        )}
      </form>
      <details className="discover-header-menu">
        <summary aria-label={kk.mapFirst.filters} title={kk.mapFirst.filters}>
          <SlidersHorizontal size={18} />
        </summary>
        <div className="discover-filter-popover">
          <label>
            {kk.mapFirst.region}
            <select
              aria-label={kk.mapFirst.region}
              value={region}
              onChange={(e) => onRegion(e.target.value as Region)}
            >
              {(Object.keys(kk.dashboard.regions) as Region[]).map((r) => (
                <option key={r} value={r}>
                  {kk.dashboard.regions[r]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kk.mapFirst.interest}
            <select
              aria-label={kk.mapFirst.interest}
              value={interest}
              onChange={(e) => onInterest(e.target.value as Interest | "all")}
            >
              {(["all", "culture", "nature", "city"] as const).map((v) => (
                <option key={v} value={v}>
                  {v === "all" ? kk.mapFirst.allInterests : kk.mapFirst[v]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      <details className="discover-header-menu tools-menu">
        <summary aria-label={kk.mapFirst.more} title={kk.mapFirst.more}>
          <Ellipsis size={20} />
        </summary>
        <div className="discover-tools-popover">
          <QuickActions />
          <BackendCatalog />
          <Link to="/explore">
            {kk.nav.explore}
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </details>
    </div>
  );
}
