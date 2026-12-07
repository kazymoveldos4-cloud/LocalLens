import { apiBaseUrl } from "./api";
import { getAuth, logout } from "./auth";
import { supabase } from "./supabase";
import { kk, UiError } from "../shared/i18n";
import domains from "../shared/data/ticketDomains.json";
export const categories = [
  "concerts",
  "festivals",
  "sports",
  "exhibitions",
  "theatre",
  "culture",
  "other",
] as const;
export interface EventPrice {
  minimum: string | null;
  maximum: string | null;
  currency: string | null;
}
export interface TravelEvent {
  id: string;
  source: "catalog" | "ticketmaster" | "seatgeek";
  external_id: string;
  local_end_date?: string | null;
  evidence?: {
    event_url: string;
    coordinate_source_url: string;
    checked_at: string;
    coordinate_precision: "venue_complex";
    price_source_url: string | null;
    price_note: string | null;
    schedule_note: string;
  } | null;
  name: string;
  description: string | null;
  category: (typeof categories)[number];
  country: string | null;
  country_code: string | null;
  city: string | null;
  venue: string | null;
  address: string | null;
  starts_at: string | null;
  ends_at: string | null;
  local_date: string | null;
  local_time: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  ticket_url: string | null;
  prices: EventPrice[];
  free_confirmed: boolean;
  status: keyof typeof kk.events6.status;
  phase: keyof typeof kk.events6.phase;
  updated_at: string;
  expires_at: string;
  catalogued: boolean;
}
export interface EventsPage {
  events: TravelEvent[];
  page: number;
  total_pages: number;
  provider_total: number;
  cached: boolean;
  filtered_on_page: boolean;
  fetched_at: string;
}
export interface EventFilters {
  q: string;
  country: string;
  city: string;
  start: string;
  end: string;
  category: string;
  currency: string;
  max_price: string;
  free_only: boolean;
  sort: string;
  page: number;
}
export interface SavedTravelEvent {
  id: string;
  event_id: string;
  created_at: string;
  event: TravelEvent | null;
}
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function safeTicket(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\]/.test(value))
    return false;
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      (!u.port || u.port === "443") &&
      domains.some((d) => u.hostname === d || u.hostname === "www." + d) &&
      !!u.pathname &&
      !u.search &&
      !u.hash
    );
  } catch {
    return false;
  }
}
export function eventsError(code: number) {
  return new UiError(
    code === 401
      ? kk.account.authRequired
      : code === 429
        ? kk.events6.quota
        : code === 409
          ? kk.events6.conflict
          : code === 422
            ? kk.events6.invalid
            : code === 503
              ? kk.events6.unavailable
              : kk.events6.error,
  );
}
export function parseEvent(value: unknown): TravelEvent {
  const e = value as TravelEvent;
  if (
    !e ||
    !uuid.test(e.id) ||
    !["catalog", "ticketmaster", "seatgeek"].includes(e.source as string) ||
    !/^[-A-Za-z0-9_]{1,100}$/.test(e.external_id) ||
    typeof e.name !== "string" ||
    !e.name.trim() ||
    e.name.length > 200 ||
    !categories.includes(e.category) ||
    !Object.hasOwn(kk.events6.status, e.status) ||
    !Object.hasOwn(kk.events6.phase, e.phase) ||
    typeof e.catalogued !== "boolean" ||
    !Number.isFinite(Date.parse(e.updated_at)) ||
    !Number.isFinite(Date.parse(e.expires_at)) ||
    (e.ticket_url !== null && !safeTicket(e.ticket_url)) ||
    (e.source === "catalog" && (!e.evidence || e.evidence.event_url !== e.ticket_url ||
      (e.prices?.length > 0 && !e.evidence.price_source_url))) ||
    !Array.isArray(e.prices) ||
    (e.source === "seatgeek" && (e.prices.length > 0 || e.free_confirmed)) ||
    e.prices.length > 8 ||
    e.prices.some(
      (p) =>
        [p.minimum, p.maximum].some(
          (n) =>
            n !== null &&
            (typeof n !== "string" ||
              !/^\d+(?:\.\d{1,2})?$/.test(n) ||
              !Number.isFinite(Number(n)) ||
              Number(n) < 0),
        ) ||
        (p.currency !== null && !/^[A-Z]{3}$/.test(p.currency)),
    ) ||
    (e.latitude === null) !== (e.longitude === null) ||
    (e.latitude !== null &&
      (!Number.isFinite(e.latitude) || Math.abs(e.latitude) > 90)) ||
    (e.longitude !== null &&
      (!Number.isFinite(e.longitude) || Math.abs(e.longitude) > 180))
  )
    throw eventsError(502);
  return e;
}
export function parseEvents(value: unknown): EventsPage {
  const d = value as EventsPage;
  if (
    !d ||
    !Array.isArray(d.events) ||
    d.events.length > 20 ||
    ![d.page, d.total_pages, d.provider_total].every(
      (n) => Number.isInteger(n) && n >= 0,
    ) ||
    typeof d.cached !== "boolean" ||
    typeof d.filtered_on_page !== "boolean" ||
    !Number.isFinite(Date.parse(d.fetched_at))
  )
    throw eventsError(502);
  const events = d.events.map(parseEvent);
  if (new Set(events.map((e) => e.id)).size !== events.length)
    throw eventsError(502);
  return { ...d, events };
}
export function eventQuery(filters: EventFilters, refresh = false) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== "" && value !== false) params.set(key, String(value));
  }
  if (refresh) params.set("refresh", "true");
  return params.toString();
}
async function request(
  path: string,
  signal: AbortSignal,
  method = "GET",
  body?: unknown,
) {
  const owner = getAuth().session?.user.id;
  if (!owner || !supabase) throw eventsError(401);
  const { data, error } = await supabase.auth.getSession();
  if (
    error ||
    !data.session ||
    data.session.user.id !== owner ||
    getAuth().session?.user.id !== owner
  )
    throw eventsError(401);
  let r: Response;
  try {
    r = await fetch(apiBaseUrl + "/api/" + path, {
      method,
      signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
      headers: {
        Authorization: "Bearer " + data.session.access_token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw eventsError(0);
  }
  if (getAuth().session?.user.id !== owner)
    throw new UiError(kk.account.accountChanged);
  if (r.status === 401) {
    await logout().catch(() => {});
    throw eventsError(401);
  }
  if (!r.ok) throw eventsError(r.status);
  if (r.status === 204) return null;
  try {
    return await r.json();
  } catch {
    throw eventsError(502);
  }
}
export async function searchEvents(
  filters: EventFilters,
  signal: AbortSignal,
  refresh = false,
) {
  return parseEvents(
    await request("top-events?" + eventQuery(filters, refresh), signal),
  );
}
export async function eventDetail(id: string, signal: AbortSignal) {
  if (!uuid.test(id)) throw eventsError(422);
  return parseEvent(await request("top-events/" + id, signal));
}
export async function savedEvents(
  signal: AbortSignal,
): Promise<SavedTravelEvent[]> {
  const all: SavedTravelEvent[] = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const d = (await request(
      "top-events/saved?limit=100&offset=" + offset,
      signal,
    )) as { events: SavedTravelEvent[] };
    if (!d || !Array.isArray(d.events)) throw eventsError(502);
    for (const r of d.events) {
      if (
        !uuid.test(r.id) ||
        !uuid.test(r.event_id) ||
        !Number.isFinite(Date.parse(r.created_at))
      )
        throw eventsError(502);
      all.push({ ...r, event: r.event ? parseEvent(r.event) : null });
    }
    if (d.events.length < 100) return all;
  }
  throw eventsError(502);
}
export async function saveEvent(
  e: TravelEvent,
  remove: boolean,
  signal: AbortSignal,
) {
  if (!e.catalogued) throw new UiError(kk.events6.notCatalogued);
  await request(
    remove ? "saved/events/" + e.id : "saved",
    signal,
    remove ? "DELETE" : "POST",
    remove ? undefined : { type: "event", item_id: e.id },
  );
}
export async function removeSavedEvent(id: string, signal: AbortSignal) {
  if (!uuid.test(id)) throw eventsError(422);
  await request("saved/events/" + id, signal, "DELETE");
}
