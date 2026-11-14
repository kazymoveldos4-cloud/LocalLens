import { apiBaseUrl } from "./api";
import { supabase } from "./supabase";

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
  const response = await fetch(`${apiBaseUrl}/api/places`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error("Не удалось загрузить проверенный каталог.");
  return (await response.json()).places;
}

export async function aiRequest<T>(
  path: string,
  data: object | File,
  consent = false,
): Promise<T> {
  if (!supabase)
    throw new Error("Для AI нужен настроенный Supabase и вход в аккаунт.");
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error || !session) throw new Error("Сначала войдите в аккаунт.");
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
    const messages: Record<number, string> = {
      401: "Сессия недействительна. Войдите снова.",
      413: "Файл или запрос слишком большой. Максимум изображения — 5 MiB.",
      415: "Нужен настоящий JPEG, PNG или WebP без анимации.",
      422: "Проверьте запрос, изображение и согласие на обработку.",
      429: `Лимит AI-запросов. Повторите через ${response.headers.get("Retry-After") ?? "60"} с.`,
      502: "AI не смог дать допустимый ответ. Попробуйте уточнить запрос.",
      503: "Сервис AI недоступен или не настроен на сервере.",
      504: "AI не успел ответить. Можно повторить запрос позже.",
    };
    throw new Error(
      messages[response.status] ?? "Запрос не выполнен. Попробуйте позже.",
    );
  }
  return response.json();
}
