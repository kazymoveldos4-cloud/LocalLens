import { useEffect, useState } from "react";
import {
  getCatalog,
  getCatalogCategories,
  normalizeSearch,
  type CatalogCategory,
  type CatalogFilters,
  type CatalogPlace,
} from "../../lib/catalog";
import { kk } from "../i18n";
export function usePlacesCatalog(gems: boolean, filters: CatalogFilters) {
  const [base, setBase] = useState<CatalogPlace[] | null>(null),
    [places, setPlaces] = useState<CatalogPlace[]>([]),
    [categories, setCategories] = useState<CatalogCategory[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [debounced, setDebounced] = useState(filters.q ?? "");
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(filters.q ?? ""), 250);
    return () => clearTimeout(timeout);
  }, [filters.q]);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setBase(null);
    setPlaces([]);
    setCategories([]);
    setLoading(true);
    setError("");
    void Promise.all([
      getCatalog({ hidden_gem: gems ? true : undefined }, controller.signal),
      getCatalogCategories(controller.signal),
    ])
      .then(([rows, cats]) => {
        if (alive) {
          setBase(rows);
          setCategories(cats);
        }
      })
      .catch(() => {
        if (alive) {
          setError(kk.catalog.unavailable);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [gems, attempt]);
  useEffect(() => {
    if (base === null) return;
    const controller = new AbortController();
    let alive = true;
    setPlaces([]);
    setLoading(true);
    setError("");
    const q = normalizeSearch(debounced);
    if (!q && !filters.country && !filters.category_id) {
      setPlaces(base);
      setLoading(false);
      return;
    }
    void getCatalog(
      {
        q,
        country: filters.country,
        category_id: filters.category_id,
        hidden_gem: gems ? true : undefined,
      },
      controller.signal,
    )
      .then((rows) => {
        if (alive) setPlaces(rows);
      })
      .catch((error) => {
        if (alive)
          setError(
            error instanceof Error ? error.message : kk.catalog.unavailable,
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [base, debounced, filters.country, filters.category_id, gems, attempt]);
  return {
    places,
    categories,
    countries: [...new Set((base ?? []).map((p) => p.country))].sort((a, b) =>
      a.localeCompare(b, "kk-KZ"),
    ),
    loading: loading || debounced !== (filters.q ?? ""),
    error,
    retry: () => setAttempt((n) => n + 1),
  };
}
