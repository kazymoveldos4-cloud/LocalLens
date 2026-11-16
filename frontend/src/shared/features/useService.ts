import { useEffect, useState } from "react";
import { apiBaseUrl } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { loadPlaces } from "../../lib/ai";
import { fromPlace, type MapPoint } from "./data";
export function useService() {
  const [configured, setConfigured] = useState<boolean | null>(null),
    [signedIn, setSignedIn] = useState(false),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const client = supabase;
    if (!client) return;
    void client.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session));
      })
      .catch(() => {
        if (active) setSignedIn(false);
      });
    const { data } = client.auth.onAuthStateChange((_event, s) => {
      if (active) setSignedIn(Boolean(s));
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const control = new AbortController();
    setError(false);
    setConfigured(null);
    void fetch(apiBaseUrl + "/api/ai/status", {
      signal: AbortSignal.any([control.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (typeof d.configured !== "boolean") throw Error();
        if (alive) setConfigured(d.configured);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
      control.abort();
    };
  }, [attempt]);
  return {
    configured,
    signedIn,
    error,
    ready: configured === true && signedIn,
    retry: () => setAttempt((v) => v + 1),
  };
}
export function useCatalog() {
  const [points, setPoints] = useState<MapPoint[]>([]),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void loadPlaces()
      .then((items) => {
        if (active)
          setPoints(
            items.map(fromPlace).filter((p): p is MapPoint => p !== null),
          );
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  return { points, error, loading, retry: () => setAttempt((v) => v + 1) };
}
