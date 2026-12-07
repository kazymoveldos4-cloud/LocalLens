import { useSyncExternalStore } from "react";
import { getAuth, subscribeAuth } from "./auth";
import {
  listSaved,
  listTrips,
  privateRequest,
  type SavedPlace,
  type CloudTrip,
} from "./account";
import { kk } from "../shared/i18n";
type State = {
  owner: string | null;
  places: SavedPlace[];
  trips: CloudTrip[];
  loading: boolean;
  error: string;
  pending: string[];
};
let state: State = {
  owner: null,
  places: [],
  trips: [],
  loading: false,
  error: "",
  pending: [],
};
const listeners = new Set<() => void>();
let epoch = 0,
  loadId = 0;
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
export function getCloud() {
  const owner = getAuth().session?.user.id ?? null;
  return state.owner === owner ? state : empty;
}
const empty: State = {
  owner: null,
  places: [],
  trips: [],
  loading: false,
  error: "",
  pending: [],
};
export function useCloud() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getCloud,
    getCloud,
  );
}
export async function refreshCloud() {
  const owner = getAuth().session?.user.id;
  if (!owner) return;
  const generation = epoch,
    request = ++loadId;
  set({ loading: true, error: "" });
  try {
    const [places, trips] = await Promise.all([
      listSaved(owner),
      listTrips(owner),
    ]);
    if (
      epoch === generation &&
      request === loadId &&
      getAuth().session?.user.id === owner
    )
      set({ owner, places, trips, loading: false });
  } catch (error) {
    if (epoch === generation && request === loadId)
      set({
        loading: false,
        error: error instanceof Error ? error.message : kk.account.cloudError,
      });
  }
}
function changed() {
  const owner = getAuth().session?.user.id ?? null;
  if (owner !== state.owner) {
    epoch++;
    state = {
      owner,
      places: [],
      trips: [],
      loading: Boolean(owner),
      error: "",
      pending: [],
    };
    listeners.forEach((fn) => fn());
    if (owner) queueMicrotask(() => void refreshCloud());
  }
}
subscribeAuth(changed);
changed();
export async function toggleCloudPlace(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return;
  const owner = getAuth().session?.user.id;
  if (
    !owner ||
    state.owner !== owner ||
    state.pending.includes(id) ||
    state.loading
  )
    return;
  const generation = epoch;
  set({ pending: [...state.pending, id], error: "" });
  const exists = state.places.some((p) => p.place_id === id);
  try {
    await privateRequest(
      exists ? "saved/places/" + id : "saved",
      exists ? "DELETE" : "POST",
      exists ? undefined : { type: "place", item_id: id },
      owner,
    );
    if (generation === epoch) await refreshCloud();
  } catch (error) {
    if (generation === epoch)
      set({
        error: error instanceof Error ? error.message : kk.account.saveError,
      });
  } finally {
    if (generation === epoch)
      set({ pending: state.pending.filter((x) => x !== id) });
  }
}
