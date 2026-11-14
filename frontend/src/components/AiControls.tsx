import { useEffect, useId, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Place } from "../lib/ai";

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
    return (
      <div className="ai-auth-note">
        Вход пока недоступен: подключите Supabase по инструкции проекта.
        AI-запросы требуют аккаунта.
      </div>
    );
  if (session)
    return (
      <div className="ai-auth-note">
        Вы вошли: {session.user.email ?? "аккаунт подключён"}. Сессия хранится
        только в памяти.{" "}
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            void supabase?.auth.signOut({ scope: "local" });
          }}
        >
          Выйти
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
          setError(
            "Вход не выполнен. Проверьте аккаунт и подключение к Supabase.",
          );
        } finally {
          setBusy(false);
          setPassword("");
        }
      }}
    >
      <p>
        Для AI войдите в существующий аккаунт Supabase. Регистрация здесь пока
        не подключена.
      </p>
      <label>
        Email
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        Пароль
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button className="button secondary" disabled={busy}>
        {busy ? "Входим…" : "Войти"}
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
      <span>
        {image
          ? "Разрешаю отправить изображение Google Gemini для анализа. Не загружайте чужие личные данные."
          : "Разрешаю отправить этот запрос и выбранные предпочтения Google Gemini. Не включайте личные данные."}
      </span>
    </label>
  );
}

export function PlaceCards({ places }: { places: Place[] }) {
  return (
    <div className="ai-place-list">
      {places.map((place) => (
        <article className="ai-place" key={place.id}>
          <h3>{place.name}</h3>
          <p>{place.country}</p>
          <a href={place.source_url} target="_blank" rel="noopener noreferrer">
            Источник UNESCO ↗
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
      setError(
        error instanceof Error ? error.message : "Не удалось выполнить запрос.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { result, busy, error, run };
}
