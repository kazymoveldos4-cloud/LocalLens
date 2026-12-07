import { useEffect, useState } from "react";
import { getAuth, useAuth } from "../../lib/auth";
import {
  savedEvents,
  saveEvent,
  type SavedTravelEvent,
  type TravelEvent,
} from "../../lib/events";
import { userError } from "../../shared/i18n";
const listeners = new Set<() => void>();
export function useEventLibrary() {
  const owner = useAuth().session?.user.id,
    [rows, setRows] = useState<SavedTravelEvent[]>([]),
    [dataOwner, setDataOwner] = useState<string>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [pending, setPending] = useState<string[]>([]),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setRows([]);
    setDataOwner(owner);
    setError("");
    setPending([]);
    if (!owner) return () => c.abort();
    setLoading(true);
    void savedEvents(c.signal)
      .then((r) => {
        if (!c.signal.aborted && getAuth().session?.user.id === owner)
          setRows(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(userError(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [owner, tick]);
  async function toggle(e: TravelEvent) {
    if (!owner || pending.includes(e.id)) return;
    const current = owner;
    setPending((p) => [...p, e.id]);
    setError("");
    try {
      await saveEvent(
        e,
        rows.some((r) => r.event_id === e.id),
        new AbortController().signal,
      );
      if (getAuth().session?.user.id === current)
        listeners.forEach((fn) => fn());
    } catch (err) {
      if (getAuth().session?.user.id === current) setError(userError(err));
    } finally {
      if (getAuth().session?.user.id === current)
        setPending((p) => p.filter((id) => id !== e.id));
    }
  }
  return {
    rows: owner && dataOwner === owner ? rows : [],
    error: dataOwner === owner ? error : "",
    loading: Boolean(owner) && (dataOwner !== owner || loading),
    pending: dataOwner === owner ? pending : [],
    toggle,
    refresh: () => listeners.forEach((fn) => fn()),
  };
}
