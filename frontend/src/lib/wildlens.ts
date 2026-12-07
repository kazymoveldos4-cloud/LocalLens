import { apiBaseUrl } from "./api";
import { getAuth, logout } from "./auth";
import { supabase } from "./supabase";
import { kk, UiError } from "../shared/i18n";
import { parseCatalogPlace, type CatalogPlace } from "./catalog";
export type Confidence = "high" | "medium" | "low" | "unknown";
export interface Hypothesis {
  name: string;
  country: string;
  region: string;
  reasoning: string;
  category: string;
  keywords: string[];
  confidence: Confidence;
}
export interface Analysis {
  confidence: Confidence;
  needs_more_info: boolean;
  privacy_sensitive: boolean;
  observations: string[];
  hypotheses: Hypothesis[];
  clarification: string;
}
export interface WildSearch {
  id: string;
  created_at: string;
  status: "completed" | "unknown";
  result: Analysis;
  place_ids: string[];
  places: CatalogPlace[];
}
export type HistoryItem = Pick<WildSearch, "id" | "created_at" | "status">;
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const confidence = (v: unknown): v is Confidence =>
  ["high", "medium", "low", "unknown"].includes(v as string);
const text = (s: unknown, max: number): s is string =>
  typeof s === "string" && s.length <= max;
export function wildError(status: number) {
  return new UiError(
    status === 401
      ? kk.account.authRequired
      : status === 429
        ? kk.wildlens5.quota
        : status === 503
          ? kk.wildlens5.unavailable
          : status === 413
            ? kk.wildlens5.large
            : [415, 422].includes(status)
              ? kk.wildlens5.fileError
              : kk.wildlens5.failed,
  );
}
export function parseHistory(value: unknown): HistoryItem[] {
  const data = value as { searches: HistoryItem[] };
  if (
    !data ||
    !Array.isArray(data.searches) ||
    data.searches.length > 100 ||
    data.searches.some(
      (x) =>
        !uuid.test(x.id) ||
        !Number.isFinite(Date.parse(x.created_at)) ||
        !["completed", "unknown"].includes(x.status),
    )
  )
    throw wildError(502);
  return data.searches;
}
export function parseSearch(value: unknown): WildSearch {
  const x = value as WildSearch;
  parseHistory({ searches: [x] });
  const a = x.result;
  if (
    !a ||
    !confidence(a.confidence) ||
    typeof a.needs_more_info !== "boolean" ||
    typeof a.privacy_sensitive !== "boolean" ||
    !text(a.clarification, 600) ||
    !Array.isArray(a.observations) ||
    a.observations.length > 8 ||
    a.observations.some((s) => !text(s, 250)) ||
    !Array.isArray(a.hypotheses) ||
    a.hypotheses.length > 5 ||
    a.hypotheses.some(
      (h) =>
        !text(h.name, 160) ||
        !text(h.country, 100) ||
        !text(h.region, 100) ||
        !text(h.reasoning, 700) ||
        !text(h.category, 100) ||
        !confidence(h.confidence) ||
        !Array.isArray(h.keywords) ||
        h.keywords.length > 8 ||
        h.keywords.some((s) => !text(s, 80)),
    ) ||
    !Array.isArray(x.place_ids) ||
    x.place_ids.length > 8 ||
    x.place_ids.some((id) => !uuid.test(id)) ||
    !Array.isArray(x.places) ||
    x.places.length > 8
  )
    throw wildError(502);
  const places = x.places.map(parseCatalogPlace);
  if (
    (x.status === "unknown") !== (a.confidence === "unknown") ||
    (a.confidence === "unknown" && places.length > 0) ||
    new Set(x.place_ids).size !== x.place_ids.length ||
    new Set(places.map((p) => p.id)).size !== places.length ||
    places.length !== x.place_ids.length ||
    places.some((p) => !x.place_ids.includes(p.id)) ||
    (a.privacy_sensitive && (places.length > 0 || a.hypotheses.length > 0))
  )
    throw wildError(502);
  return { ...x, places };
}
async function request(
  path: string,
  method: string,
  signal: AbortSignal,
  body?: BodyInit,
  extra: Record<string, string> = {},
) {
  const owner = getAuth().session?.user.id;
  if (!owner || !supabase) throw wildError(401);
  const { data, error } = await supabase.auth.getSession();
  if (
    error ||
    !data.session ||
    getAuth().session?.user.id !== owner ||
    data.session.user.id !== owner
  )
    throw wildError(401);
  let response: Response;
  try {
    response = await fetch(apiBaseUrl + "/api/wildlens/" + path, {
      method,
      body,
      signal,
      headers: {
        Authorization: "Bearer " + data.session.access_token,
        ...extra,
      },
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw wildError(0);
  }
  if (signal.aborted) throw new DOMException("", "AbortError");
  if (getAuth().session?.user.id !== owner)
    throw new UiError(kk.account.accountChanged);
  if (response.status === 401) {
    await logout().catch(() => {});
    throw wildError(401);
  }
  if (!response.ok) throw wildError(response.status);
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    throw wildError(502);
  }
}
export async function analyzeImage(
  file: File,
  hint: string,
  consent: boolean,
  signal: AbortSignal,
) {
  if (!consent || hint.length > 500) throw wildError(422);
  const bytes = new TextEncoder().encode(hint);
  const encoded = btoa(
    Array.from(bytes, (b) => String.fromCharCode(b)).join(""),
  );
  return parseSearch(
    await request("searches", "POST", signal, file, {
      "Content-Type": file.type,
      "X-AI-Consent": "true",
      "X-WildLens-Hint": encoded,
    }),
  );
}
export async function wildHistory(signal: AbortSignal, offset = 0) {
  return parseHistory(
    await request("searches?limit=30&offset=" + offset, "GET", signal),
  );
}
export async function openSearch(id: string, signal: AbortSignal) {
  if (!uuid.test(id)) throw wildError(422);
  return parseSearch(await request("searches/" + id, "GET", signal));
}
export async function deleteSearch(id: string, signal: AbortSignal) {
  if (!uuid.test(id)) throw wildError(422);
  await request("searches/" + id, "DELETE", signal);
}
export async function manualSearch(hint: string, signal: AbortSignal) {
  const data = (await request(
    "catalog-search",
    "POST",
    signal,
    JSON.stringify({ hint }),
    {
      "Content-Type": "application/json",
    },
  )) as { mode: string; places: unknown[] };
  if (data.mode !== "manual_catalog_search" || !Array.isArray(data.places))
    throw wildError(502);
  return data.places.map(parseCatalogPlace);
}
