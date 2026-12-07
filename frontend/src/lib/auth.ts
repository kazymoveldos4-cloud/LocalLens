import { useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { kk, UiError } from "../shared/i18n";
type State = {
  session: Session | null;
  ready: boolean;
  recovering: boolean;
  error: boolean;
};
let state: State = {
  session: null,
  ready: !supabase,
  recovering: false,
  error: false,
};
const listeners = new Set<() => void>();
let revision = 0;
function publish(next: State) {
  state = next;
  revision++;
  listeners.forEach((fn) => fn());
}
export const getAuth = () => state;
export function subscribeAuth(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useAuth() {
  return useSyncExternalStore(subscribeAuth, getAuth, getAuth);
}
if (supabase) {
  supabase.auth.onAuthStateChange((event, session) =>
    publish({
      session,
      ready: true,
      error: false,
      recovering:
        event === "PASSWORD_RECOVERY" || Boolean(session && state.recovering),
    }),
  );
  const initialRevision = revision;
  void supabase.auth
    .getSession()
    .then(({ data, error }) => {
      if (revision === initialRevision)
        publish({
          session: error ? null : data.session,
          ready: true,
          recovering: false,
          error: Boolean(error),
        });
    })
    .catch(() => {
      if (revision === initialRevision)
        publish({ session: null, ready: true, recovering: false, error: true });
    });
}
function authError(error: unknown): never {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  throw new UiError(
    code === "over_email_send_rate_limit" || code === "over_request_rate_limit"
      ? kk.account.rateLimited
      : code === "invalid_credentials"
        ? kk.account.invalidCredentials
        : kk.account.failed,
  );
}
export async function login(email: string, password: string) {
  if (!supabase) throw new UiError(kk.account.unavailable);
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) authError(error);
}
export async function register(email: string, password: string, name: string) {
  if (!supabase) throw new UiError(kk.account.unavailable);
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { display_name: name.trim() || undefined } },
  });
  if (error) authError(error);
  return Boolean(data.session);
}
export async function sendRecovery(email: string) {
  if (!supabase) throw new UiError(kk.account.unavailable);
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error) authError(error);
}
export async function verifyEmail(
  email: string,
  token: string,
  recovery: boolean,
) {
  if (!supabase) throw new UiError(kk.account.unavailable);
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: recovery ? "recovery" : "email",
  });
  if (error) authError(error);
}
export async function changePassword(password: string) {
  if (!supabase) throw new UiError(kk.account.unavailable);
  const { error } = await supabase.auth.updateUser({ password });
  if (error) authError(error);
  publish({ ...state, recovering: false });
}
export async function logout() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) authError(error);
  publish({ session: null, ready: true, recovering: false, error: false });
}
