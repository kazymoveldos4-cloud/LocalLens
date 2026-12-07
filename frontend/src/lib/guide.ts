import { apiBaseUrl } from "./api";
import { supabase } from "./supabase";
import { getAuth, logout } from "./auth";
import { kk, UiError } from "../shared/i18n";
import { parseCatalogPlace, type CatalogPlace } from "./catalog";
export interface Activity {
  period: "morning" | "afternoon" | "evening";
  description: string;
  place_id: string | null;
}
export interface GuidePlan {
  title: string;
  destination: string;
  budget_note: string;
  transport_note: string;
  days: { activities: Activity[] }[];
}
export interface Answer {
  answer: string;
  places: CatalogPlace[];
  general_advice: string[];
  clarification: string | null;
  plan: GuidePlan | null;
  conversation_id: string;
}
export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  result?: Answer;
}
export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
}
export interface SendGuide {
  message: string;
  external_processing_consent: true;
  conversation_id?: string;
  plan_days?: number;
  regenerate?: boolean;
  filters: {
    country?: string;
    city?: string;
    category_id?: string;
    hidden_gem?: boolean;
    interests?: string[];
  };
}
export function guideError(status: number) {
  return new UiError(
    status === 429
      ? kk.guide4.quota
      : status === 504
        ? kk.guide4.timeout
        : status === 502
          ? kk.guide4.invalid
          : status === 401
            ? kk.account.expired
            : status === 503
              ? kk.guide4.error
              : kk.guide4.error,
  );
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const bounded = (v: unknown, n: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= n;
export function parseAnswer(value: unknown): Answer {
  const a = value as Answer;
  if (
    !a ||
    !bounded(a.answer, 12000) ||
    !uuid.test(a.conversation_id) ||
    !Array.isArray(a.places) ||
    a.places.length > 8 ||
    !Array.isArray(a.general_advice) ||
    a.general_advice.length > 8 ||
    a.general_advice.some((x) => !bounded(x, 1200)) ||
    (a.clarification !== null && !bounded(a.clarification, 600))
  )
    throw guideError(502);
  a.places = a.places.map(parseCatalogPlace);
  if (new Set(a.places.map((p) => p.id)).size !== a.places.length)
    throw guideError(502);
  if (a.plan) {
    if (
      !bounded(a.plan.title, 200) ||
      !bounded(a.plan.destination, 200) ||
      !bounded(a.plan.budget_note, 600) ||
      !bounded(a.plan.transport_note, 600) ||
      !Array.isArray(a.plan.days) ||
      a.plan.days.length < 1 ||
      a.plan.days.length > 14
    )
      throw guideError(502);
    for (const d of a.plan.days) {
      if (
        !Array.isArray(d.activities) ||
        d.activities.length < 1 ||
        d.activities.length > 6
      )
        throw guideError(502);
      for (const x of d.activities)
        if (
          !["morning", "afternoon", "evening"].includes(x.period) ||
          !bounded(x.description, 600) ||
          (x.place_id !== null && !a.places.some((p) => p.id === x.place_id))
        )
          throw guideError(502);
    }
  }
  return a;
}
export async function streamGuide(
  data: SendGuide,
  control: AbortSignal,
  event: (e: {
    event: string;
    text?: string;
    id?: string;
    result?: Answer;
  }) => void,
) {
  const owner = getAuth().session?.user.id;
  const auth = await supabase?.auth.getSession();
  if (!owner || !auth?.data.session || auth.data.session.user.id !== owner)
    throw guideError(401);
  const signal = AbortSignal.any([control, AbortSignal.timeout(80000)]);
  const response = await fetch(apiBaseUrl + "/api/ai-guide/stream", {
    method: "POST",
    signal,
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + auth.data.session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    if (response.status === 401 && getAuth().session?.user.id === owner)
      await logout().catch(() => {});
    throw guideError(response.status);
  }
  if (!response.body) throw guideError(502);
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    complete = false,
    total = 0;
  try {
    while (true) {
      const { done, value } = await readChunk(reader, signal);
      if (getAuth().session?.user.id !== owner)
        throw new UiError(kk.account.accountChanged);
      buffer += decoder.decode(value, { stream: !done });
      total += value?.length ?? 0;
      if (total > 300000) throw guideError(502);
      let end: number;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        const e = JSON.parse(line);
        if (e.event === "error") throw guideError(e.status);
        if (e.event === "complete") {
          e.result = parseAnswer(e.result);
          complete = true;
        }
        if (
          e.event === "delta" &&
          (typeof e.text !== "string" || e.text.length > 12000)
        )
          throw guideError(502);
        event(e);
      }
      if (done) break;
    }
    if (!complete) throw guideError(502);
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  return new Promise((resolve, reject) => {
    const abort = () => {
      void reader.cancel().catch(() => {});
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    reader
      .read()
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export function parseConversation(value: unknown): Conversation {
  const c = value as Conversation;
  if (
    !c ||
    !uuid.test(c.id) ||
    !bounded(c.title, 100) ||
    !Array.isArray(c.messages) ||
    c.messages.length > 1000
  )
    throw guideError(502);
  const messages = c.messages.map((m) => {
    if (
      !["user", "assistant"].includes(m.role) ||
      !bounded(m.text, m.role === "user" ? 2000 : 12000)
    )
      throw guideError(502);
    if (m.role === "assistant") {
      const result = parseAnswer(m.result);
      if (result.conversation_id !== c.id || result.answer !== m.text)
        throw guideError(502);
      return { ...m, result };
    }
    if (m.result != null) throw guideError(502);
    return { role: m.role, text: m.text };
  });
  return { ...c, messages };
}
export function parseHistory(value: unknown): { id: string; title: string }[] {
  const v = value as {
    storage: string;
    conversations: { id: string; title: string }[];
  };
  if (
    !v ||
    v.storage !== "supabase" ||
    !Array.isArray(v.conversations) ||
    v.conversations.length > 200 ||
    v.conversations.some((c) => !uuid.test(c.id) || !bounded(c.title, 100))
  )
    throw guideError(502);
  return v.conversations;
}
