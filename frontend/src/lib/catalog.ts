import { apiBaseUrl } from "./api";
import { kk, UiError } from "../shared/i18n";

// Distinct from the legacy AI catalog's string IDs; never pass these to /route-planner/plan.
export type CatalogPlaceId = string & {
  readonly __catalogPlaceId: unique symbol;
};
export interface CatalogPlace {
  id: CatalogPlaceId;
  name: string;
  country: string;
  city: string | null;
  description: string;
  latitude: number;
  longitude: number;
  category_id: string | null;
  is_hidden_gem: boolean;
  is_public_landmark: true;
  source_url: string;
  coordinate_source_url: string;
  verified_at: string;
}
export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
}
export interface CatalogFilters {
  q?: string;
  country?: string;
  category_id?: string;
  hidden_gem?: boolean;
}
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function https(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}
export function parseCatalogPlace(value: unknown): CatalogPlace {
  if (!value || typeof value !== "object")
    throw new UiError(kk.catalog.invalid);
  const p = value as CatalogPlace;
  if (
    !UUID.test(p.id) ||
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 200 ||
    typeof p.country !== "string" ||
    !p.country.trim() ||
    p.country.length > 100 ||
    !(p.city === null || typeof p.city === "string") ||
    typeof p.description !== "string" ||
    p.description.length > 4000 ||
    !Number.isFinite(p.latitude) ||
    Math.abs(p.latitude) > 90 ||
    !Number.isFinite(p.longitude) ||
    Math.abs(p.longitude) > 180 ||
    !(p.category_id === null || UUID.test(p.category_id)) ||
    typeof p.is_hidden_gem !== "boolean" ||
    p.is_public_landmark !== true ||
    !https(p.source_url) ||
    !https(p.coordinate_source_url) ||
    typeof p.verified_at !== "string" ||
    !Number.isFinite(Date.parse(p.verified_at))
  )
    throw new UiError(kk.catalog.invalid);
  return p;
}
async function request(path: string, signal?: AbortSignal): Promise<unknown> {
  try {
    const r = await fetch(apiBaseUrl + path, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
        : AbortSignal.timeout(12000),
      headers: { Accept: "application/json" },
    });
    if (!r.ok)
      throw new UiError(
        r.status === 422 ? kk.catalog.searchError : kk.catalog.unavailable,
      );
    try {
      return await r.json();
    } catch {
      throw new UiError(kk.catalog.invalid);
    }
  } catch (error) {
    if (error instanceof UiError || signal?.aborted) throw error;
    throw new UiError(kk.catalog.unavailable);
  }
}
export function normalizeSearch(q: string) {
  return q.normalize("NFKC").trim().replace(/\s+/g, " ");
}
export function validSearch(q: string) {
  return q.length <= 100 && /^[\p{L}\p{N}\s\-'’]*$/u.test(q);
}
export async function getCatalog(
  filters: CatalogFilters = {},
  signal?: AbortSignal,
): Promise<CatalogPlace[]> {
  const query = new URLSearchParams({ limit: "100" });
  if (filters.q) {
    const q = normalizeSearch(filters.q);
    if (!validSearch(q)) throw new UiError(kk.catalog.searchError);
    query.set("q", q);
  }
  if (filters.country) query.set("country", filters.country);
  if (filters.category_id) {
    if (!UUID.test(filters.category_id)) throw new UiError(kk.catalog.invalid);
    query.set("category_id", filters.category_id);
  }
  if (filters.hidden_gem !== undefined)
    query.set("hidden_gem", String(filters.hidden_gem));
  const places: CatalogPlace[] = [];
  const seen = new Set<string>();
  for (let offset = 0; offset <= 10000; offset += 100) {
    query.set("offset", String(offset));
    const data = (await request("/api/places?" + query, signal)) as {
      places: unknown[];
      source: string;
    };
    if (
      !data ||
      data.source !== "supabase" ||
      !Array.isArray(data.places) ||
      data.places.length > 100
    )
      throw new UiError(kk.catalog.invalid);
    for (const row of data.places) {
      const p = parseCatalogPlace(row);
      if (seen.has(p.id)) throw new UiError(kk.catalog.invalid);
      seen.add(p.id);
      places.push(p);
    }
    if (data.places.length < 100) return places;
  }
  throw new UiError(kk.catalog.tooMany);
}
export async function getCatalogCategories(
  signal?: AbortSignal,
): Promise<CatalogCategory[]> {
  const data = await request("/api/categories?limit=100", signal);
  if (
    !Array.isArray(data) ||
    data.some(
      (c) =>
        !c ||
        !UUID.test(c.id) ||
        typeof c.slug !== "string" ||
        typeof c.name !== "string" ||
        !c.name.trim(),
    )
  )
    throw new UiError(kk.catalog.invalid);
  return data;
}
export async function getCatalogPlace(
  id: CatalogPlaceId,
  signal?: AbortSignal,
) {
  if (!UUID.test(id)) throw new UiError(kk.catalog.invalid);
  const place = parseCatalogPlace(
    await request("/api/places/" + encodeURIComponent(id), signal),
  );
  if (place.id !== id) throw new UiError(kk.catalog.invalid);
  return place;
}
