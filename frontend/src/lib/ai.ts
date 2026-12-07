import { apiBaseUrl } from "./api";
import { supabase } from "./supabase";
import { format, kk, UiError } from "../shared/i18n";
export interface Place {
  id: string;
  name: string;
  country: string;
  source_url: string;
  coordinate_source_url: string;
  latitude: number;
  longitude: number;
}
export interface Warning {
  status: number;
  detail: string;
  retry_after: string | null;
}
export interface GuideResult {
  answer: string;
  places: Place[];
  notice: string;
  insufficient_evidence?: boolean;
}
export interface RecommendationResult {
  items: { place: Place; score: number }[];
  personalization: string | null;
  ai_warning: Warning | null;
  notice: string;
}
export interface RouteResult {
  stops: Place[];
  total_distance_km: number;
  explanation: string | null;
  ai_warning: Warning | null;
  notice: string;
}
export interface WildResult {
  identified: boolean;
  privacy_sensitive: boolean;
  matches: {
    place: Place;
    confidence: "low" | "medium";
    visual_cues: string[];
  }[];
  notice: string;
}
export async function loadPlaces(): Promise<Place[]> {
  const response = await fetch(`${apiBaseUrl}/api/catalog/places`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new UiError(kk.errors.catalog);
  return (await response.json()).places;
}
export async function aiRequest<T>(
  path: string,
  data: object | File,
  consent = false,
): Promise<T> {
  if (!supabase) throw new UiError(kk.errors.authRequired);
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error || !session) throw new UiError(kk.errors.loginFirst);
  const image = data instanceof File;
  const response = await fetch(`${apiBaseUrl}/api/${path}`, {
    method: "POST",
    signal: AbortSignal.timeout(80000),
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": image ? data.type : "application/json",
      ...(image ? { "X-AI-Consent": String(consent) } : {}),
    },
    body: image ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const retry = response.headers.get("Retry-After") ?? "60";
    const seconds = /^\d+$/.test(retry)
      ? Math.max(1, Math.min(86400, Number(retry)))
      : 60;
    const messages: Record<number, string> = {
      401: kk.errors.session,
      413: kk.errors.tooLarge,
      415: kk.errors.format,
      422: kk.errors.validation,
      429: format(kk.errors.rateLimit, { seconds }),
      502: kk.errors.invalidAnswer,
      503: kk.errors.unavailable,
      504: kk.errors.timeout,
    };
    throw new UiError(messages[response.status] ?? kk.errors.generic);
  }
  return response.json();
}
