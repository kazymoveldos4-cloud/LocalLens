import { useEffect, useId, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import type { Place } from "../../lib/ai";
import { format, invalidField, kk, placeName, userError } from "../i18n";
export function AIAuthPanel() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const { data } = client.auth.onAuthStateChange((_event, value) =>
      setSession(value),
    );
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  if (!supabase)
    return <div className="ai-auth-note">{kk.auth.unavailable}</div>;
  if (session)
    return (
      <div className="ai-auth-note">
        {format(kk.auth.signedIn, {
          email: session.user.email ?? kk.auth.account,
        })}{" "}
        {kk.account.sessionStored}{" "}
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            void supabase?.auth.signOut({ scope: "local" });
          }}
        >
          {kk.auth.signOut}
        </button>
      </div>
    );
  return (
    <form
      className="ai-login"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          const result = await supabase!.auth.signInWithPassword({
            email,
            password,
          });
          if (result.error) throw result.error;
        } catch {
          setError(kk.auth.failed);
        } finally {
          setBusy(false);
          setPassword("");
        }
      }}
    >
      <p>{kk.auth.note}</p>
      <label>
        {kk.auth.email}
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onInvalid={(e) => invalidField(e.currentTarget)}
          onInput={(e) => e.currentTarget.setCustomValidity("")}
        />
      </label>
      <label>
        {kk.auth.password}
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onInvalid={(e) => invalidField(e.currentTarget)}
          onInput={(e) => e.currentTarget.setCustomValidity("")}
        />
      </label>
      <button className="button secondary" disabled={busy}>
        {busy ? kk.auth.signingIn : kk.auth.signIn}
      </button>
      {error && (
        <p role="alert" className="ai-error">
          {error}
        </p>
      )}
    </form>
  );
}
export function AIConsent({
  value,
  onChange,
  image = false,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  image?: boolean;
}) {
  const id = useId();
  return (
    <label className="ai-consent" htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{image ? kk.consent.image : kk.consent.text}</span>
    </label>
  );
}
export function PlaceCards({ places }: { places: Place[] }) {
  return (
    <div className="ai-place-list">
      {places.map((place) => (
        <article className="ai-place" key={place.id}>
          <h3>{placeName(place)}</h3>
          <p>{kk.places.country}</p>
          <a href={place.source_url} target="_blank" rel="noopener noreferrer">
            {kk.common.source}
          </a>
        </article>
      ))}
    </div>
  );
}
export function useAIAction<T>() {
  const [result, setResult] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<T>) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await action());
    } catch (error) {
      setError(userError(error));
    } finally {
      setBusy(false);
    }
  }
  return { result, busy, error, run };
}
