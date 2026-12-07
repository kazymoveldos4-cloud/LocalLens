import { useSyncExternalStore } from "react";
import {
  legacyEventIds,
  validPoint,
  type MapPoint,
  type EventId,
} from "./data";
export type DayPlan = { id: string; stops: MapPoint[] };
export type RouteDraft = { id: string; title: string; days: DayPlan[] };
export type Library = {
  version: 1;
  places: MapPoint[];
  events: EventId[];
  routes: RouteDraft[];
};
export const LIBRARY_KEY = "locallens.device-library.v1";
const empty = (): Library => ({
  version: 1,
  places: [],
  events: [],
  routes: [],
});
export function parseLibrary(raw: string | null): Library {
  if (!raw) return empty();
  if (raw.length > 2_000_000) throw Error();
  const d = JSON.parse(raw) as Library;
  if (
    d.version !== 1 ||
    !Array.isArray(d.places) ||
    d.places.length > 200 ||
    !d.places.every(validPoint) ||
    !Array.isArray(d.events) ||
    d.events.length > 100 ||
    !d.events.every((id) => legacyEventIds.includes(id)) ||
    !Array.isArray(d.routes) ||
    d.routes.length > 30 ||
    !d.routes.every(
      (r) =>
        typeof r.id === "string" &&
        r.id.length <= 100 &&
        typeof r.title === "string" &&
        r.title.trim().length > 0 &&
        r.title.length <= 80 &&
        Array.isArray(r.days) &&
        r.days.length > 0 &&
        r.days.length <= 14 &&
        r.days.every(
          (day) =>
            typeof day.id === "string" &&
            Array.isArray(day.stops) &&
            day.stops.length <= 50 &&
            day.stops.every(validPoint),
        ),
    )
  )
    throw Error();
  return d;
}
type Snapshot = { data: Library; error: "invalid" | "persist" | null };
const listeners = new Set<() => void>();
const server: Snapshot = { data: empty(), error: null };
let snapshot: Snapshot = server;
function read(): Snapshot {
  let raw: string | null = null;
  try {
    raw =
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem(LIBRARY_KEY);
  } catch {
    return { data: empty(), error: "persist" };
  }
  try {
    return { data: parseLibrary(raw), error: null };
  } catch {
    return { data: empty(), error: "invalid" };
  }
}
snapshot = read();
const emit = () => listeners.forEach((fn) => fn());
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === LIBRARY_KEY || e.key === null) {
      snapshot = read();
      emit();
    }
  });
export function writeLibrary(next: Library): boolean {
  if (snapshot.error === "invalid") return false;
  try {
    const raw = JSON.stringify(next);
    parseLibrary(raw);
    window.localStorage.setItem(LIBRARY_KEY, raw);
    snapshot = { data: next, error: null };
    emit();
    return true;
  } catch {
    snapshot = { ...snapshot, error: "persist" };
    emit();
    return false;
  }
}
export const getLibrary = () => snapshot;
export function togglePlace(point: MapPoint) {
  const d = snapshot.data;
  return writeLibrary({
    ...d,
    places: d.places.some((p) => p.id === point.id)
      ? d.places.filter((p) => p.id !== point.id)
      : [point, ...d.places],
  });
}
export function toggleEvent(id: EventId) {
  const d = snapshot.data;
  return writeLibrary({
    ...d,
    events: d.events.includes(id)
      ? d.events.filter((v) => v !== id)
      : [id, ...d.events],
  });
}
export function saveRoute(route: RouteDraft) {
  const d = snapshot.data;
  return writeLibrary({
    ...d,
    routes: [route, ...d.routes.filter((r) => r.id !== route.id)],
  });
}
export function removeRoute(id: string) {
  return writeLibrary({
    ...snapshot.data,
    routes: snapshot.data.routes.filter((r) => r.id !== id),
  });
}
export function useLibrary() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getLibrary,
    () => server,
  );
}
