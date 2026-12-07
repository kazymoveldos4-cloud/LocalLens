import { supabase } from "./supabase";
import { getAuth, logout } from "./auth";
import { apiBaseUrl } from "./api";
import { kk, UiError } from "../shared/i18n";
import { parseCatalogPlace, type CatalogPlace } from "./catalog";
export interface SavedPlace {
  id: string;
  place_id: string;
  created_at: string;
  place: CatalogPlace | null;
}
export interface CloudDay {
  event_stops?: { id?: string; position?: number; event_id: string }[];
  id?: string;
  day_number?: number;
  stops: { id?: string; position?: number; place_id: string }[];
}
export interface CloudTrip {
  id: string;
  title: string;
  days: CloudDay[];
  destination_country: string | null;
  destination_city: string | null;
  start_date: string | null;
  end_date: string | null;
  version: number;
  created_at: string;
}
export type TripPayload = {
  title: string;
  days: CloudDay[];
  destination_country?: string;
  destination_city?: string;
  start_date?: string;
  end_date?: string;
};
export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  saved_places_count: number;
  trips_count: number;
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function privateRequest(
  path: string,
  method = "GET",
  body?: unknown,
  owner = getAuth().session?.user.id,
): Promise<unknown> {
  if (!supabase || !owner) throw new UiError(kk.account.authRequired);
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new UiError(kk.account.expired);
  if (data.session.user.id !== owner || getAuth().session?.user.id !== owner)
    throw new UiError(kk.account.accountChanged);
  let response: Response;
  try {
    response = await fetch(apiBaseUrl + "/api/" + path, {
      method,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + data.session.access_token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new UiError(kk.account.cloudError);
  }
  if (response.status === 401) {
    if (getAuth().session?.user.id === owner) await logout().catch(() => {});
    throw new UiError(kk.account.expired);
  }
  if (!response.ok)
    throw new UiError(
      response.status === 409
        ? kk.account.conflict
        : response.status === 422
          ? kk.account.tripInvalid
          : kk.account.cloudError,
    );
  if (getAuth().session?.user.id !== owner)
    throw new UiError(kk.account.accountChanged);
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    throw new UiError(kk.account.cloudError);
  }
}
export async function listSaved(owner: string): Promise<SavedPlace[]> {
  const result: SavedPlace[] = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const data = (await privateRequest(
      "saved?limit=100&offset=" + offset,
      "GET",
      undefined,
      owner,
    )) as { places: SavedPlace[] };
    if (!data || !Array.isArray(data.places))
      throw new UiError(kk.account.cloudError);
    for (const row of data.places) {
      const place = row.place ? parseCatalogPlace(row.place) : null;
      const placeId = row.place_id ?? place?.id;
      if (!uuid.test(row.id) || !placeId || !uuid.test(placeId))
        throw new UiError(kk.account.cloudError);
      result.push({ ...row, place_id: placeId, place });
    }
    if (data.places.length < 100) return result;
  }
  throw new UiError(kk.account.cloudError);
}
export function parseTrip(value: unknown): CloudTrip {
  const t = value as CloudTrip;
  if (
    !t ||
    !uuid.test(t.id) ||
    typeof t.title !== "string" ||
    !Array.isArray(t.days) ||
    t.days.length < 1 ||
    t.days.length > 14 ||
    t.days.some(
      (d) =>
        !Array.isArray(d.stops) ||
        d.stops.length > 50 ||
        d.stops.some((s) => !uuid.test(s.place_id)) ||
        (d.event_stops !== undefined &&
          (!Array.isArray(d.event_stops) ||
            d.event_stops.length + d.stops.length > 50 ||
            d.event_stops.some((s) => !uuid.test(s.event_id)))),
    )
  )
    throw new UiError(kk.account.cloudError);
  return { ...t, version: t.version ?? 1 };
}
export async function listTrips(owner: string): Promise<CloudTrip[]> {
  const trips: CloudTrip[] = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const data = (await privateRequest(
      "trips?limit=100&offset=" + offset,
      "GET",
      undefined,
      owner,
    )) as { trips: unknown[] };
    if (!data || !Array.isArray(data.trips))
      throw new UiError(kk.account.cloudError);
    trips.push(...data.trips.map(parseTrip));
    if (data.trips.length < 100) return trips;
  }
  throw new UiError(kk.account.cloudError);
}
export async function saveTrip(
  data: TripPayload,
  id?: string,
  version?: number,
) {
  if (id && !uuid.test(id)) throw new UiError(kk.account.tripInvalid);
  const body = {
    ...data,
    days: data.days.map((d) => ({
      stops: d.stops.map((s) => ({ place_id: s.place_id })),
      ...(d.event_stops?.length
        ? { event_stops: d.event_stops.map((s) => ({ event_id: s.event_id })) }
        : {}),
    })),
    ...(id ? { expected_version: version } : {}),
  };
  return parseTrip(
    await privateRequest(
      id ? "trips/" + id : "trips",
      id ? "PUT" : "POST",
      body,
    ),
  );
}
export async function getTrip(id: string) {
  if (!uuid.test(id)) throw new UiError(kk.account.tripInvalid);
  return parseTrip(await privateRequest("trips/" + id));
}
export async function deleteTrip(id: string) {
  if (!uuid.test(id)) throw new UiError(kk.account.tripInvalid);
  await privateRequest("trips/" + id, "DELETE");
}
