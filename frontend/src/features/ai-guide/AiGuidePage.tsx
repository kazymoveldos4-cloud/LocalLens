import { useEffect, useRef, useState } from "react";
import { Send, Plus, Square, Copy, RefreshCw } from "lucide-react";
import { kk, userError } from "../../shared/i18n";
import { FeaturePage } from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import { AIConsent } from "../../shared/components/AiControls";
import { useService } from "../../shared/features/useService";
import { useAuth, getAuth } from "../../lib/auth";
import { getCatalogCategories, type CatalogCategory } from "../../lib/catalog";
import { privateRequest } from "../../lib/account";
import {
  streamGuide,
  type ChatMessage,
  parseConversation,
  parseHistory,
} from "../../lib/guide";
import { SafeMarkdown } from "./SafeMarkdown";
import { GuideResults } from "./GuideResults";
import { RecommendationsForm } from "./RecommendationsForm";
import "./guide.css";
export function AiGuidePage() {
  const auth = useAuth();
  return auth.session ? (
    <Chat key={auth.session.user.id} owner={auth.session.user.id} />
  ) : (
    <FeaturePage title={kk.nav.aiGuide}>
      <AccountRequired />
    </FeaturePage>
  );
}
function Chat({ owner }: { owner: string }) {
  const [historyReady, setHistoryReady] = useState(false),
    [historyError, setHistoryError] = useState("");
  const [categories, setCategories] = useState<CatalogCategory[]>([]),
    [category, setCategory] = useState("");
  const service = useService(),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [question, setQuestion] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState(""),
    [error, setError] = useState(""),
    [conversation, setConversation] = useState(""),
    [history, setHistory] = useState<{ id: string; title: string }[]>([]),
    [title, setTitle] = useState(""),
    [days, setDays] = useState(0),
    [country, setCountry] = useState(""),
    [city, setCity] = useState(""),
    [hidden, setHidden] = useState(false),
    [interests, setInterests] = useState(""),
    [notice, setNotice] = useState("");
  const control = useRef<AbortController | null>(null),
    pending = useRef(false),
    end = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    alive = useRef(true),
    box = useRef<HTMLDivElement>(null),
    stick = useRef(true),
    requestVersion = useRef(0),
    cancelCurrent = useRef<(() => void) | null>(null);
  async function loadHistory() {
    try {
      const r = await privateRequest(
        "ai-guide/conversations",
        "GET",
        undefined,
        owner,
      );
      if (alive.current) {
        const rows = parseHistory(r);
        setHistory(rows);
        setHistoryReady(true);
        setHistoryError("");
        return rows;
      }
    } catch {
      if (alive.current) {
        setHistoryReady(false);
        setHistoryError(kk.guide4.historyError);
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void loadHistory();
    const categoryControl = new AbortController();
    void getCatalogCategories(categoryControl.signal)
      .then((v) => {
        if (alive.current) setCategories(v);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      categoryControl.abort();
      control.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (stick.current)
      end.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [messages, draft, busy]);
  async function open(id: string) {
    if (pending.current) return;
    const version = ++requestVersion.current;
    setError("");
    try {
      const r = await privateRequest(
        "ai-guide/conversations/" + id,
        "GET",
        undefined,
        owner,
      );
      const checked = parseConversation(r);
      if (alive.current && version === requestVersion.current) {
        setConversation(checked.id);
        setMessages(checked.messages);
        setTitle(checked.title);
        setDraft("");
      }
    } catch (e) {
      if (alive.current && version === requestVersion.current)
        setError(userError(e));
    }
  }
  async function syncHistory() {
    if (pending.current) return;
    const version = requestVersion.current;
    const rows = await loadHistory();
    if (
      !rows ||
      !alive.current ||
      pending.current ||
      version !== requestVersion.current
    )
      return;
    if (conversation && !rows.some((row) => row.id === conversation)) {
      reset();
      return;
    }
    if (conversation) await open(conversation);
  }
  useEffect(() => {
    const focus = () => {
      if (!pending.current) void syncHistory();
    };
    const visible = () => {
      if (document.visibilityState === "visible") focus();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [conversation]);
  function reset() {
    if (pending.current) return;
    ++requestVersion.current;
    setConversation("");
    setMessages([]);
    setTitle("");
    setDraft("");
    setError("");
    setNotice("");
  }
  async function edit(kind: "rename" | "delete") {
    if (!conversation || pending.current) return;
    setError("");
    try {
      await privateRequest(
        "ai-guide/conversations/" + conversation,
        kind === "rename" ? "PUT" : "DELETE",
        kind === "rename" ? { title } : undefined,
        owner,
      );
      if (!alive.current) return;
      if (kind === "delete") reset();
      await loadHistory();
    } catch (e) {
      if (alive.current) setError(userError(e));
    }
  }
  async function send(regenerate = false) {
    const text = (regenerate ? messages.at(-2)?.text : question)?.trim();
    if (
      !text ||
      text.length < 3 ||
      text.length > 2000 ||
      !consent ||
      !service.ready ||
      !historyReady ||
      pending.current
    )
      return;
    const version = ++requestVersion.current;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setDraft("");
    stick.current = true;
    const controller = new AbortController();
    control.current = controller;
    const previous = messages;
    cancelCurrent.current = () => {
      ++requestVersion.current;
      controller.abort();
      pending.current = false;
      setMessages(previous);
      setDraft("");
      setBusy(false);
      setNotice(kk.guide4.stopped);
      if (!regenerate) setQuestion(text);
    };
    setMessages(
      regenerate
        ? messages.slice(0, -1)
        : [...messages, { role: "user", text }],
    );
    if (!regenerate) setQuestion("");
    let final = false;
    try {
      await streamGuide(
        {
          message: text,
          external_processing_consent: true,
          ...(conversation ? { conversation_id: conversation } : {}),
          ...(days ? { plan_days: days } : {}),
          regenerate,
          filters: {
            ...(country.trim() ? { country: country.trim() } : {}),
            ...(city.trim() ? { city: city.trim() } : {}),
            ...(category ? { category_id: category } : {}),
            ...(hidden ? { hidden_gem: true } : {}),
            interests: interests
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean)
              .slice(0, 6),
          },
        },
        controller.signal,
        (e) => {
          if (
            !alive.current ||
            version !== requestVersion.current ||
            getAuth().session?.user.id !== owner
          )
            return;
          if (e.event === "conversation" && e.id) {
            setConversation(e.id);
            if (!conversation) setTitle(text.slice(0, 100));
          }
          if (e.event === "delta") setDraft((d) => d + (e.text ?? ""));
          if (e.event === "complete" && e.result) {
            final = true;
            setDraft("");
            setMessages([
              ...(regenerate ? previous.slice(0, -2) : previous),
              { role: "user", text },
              { role: "assistant", text: e.result.answer, result: e.result },
            ]);
          }
        },
      );
    } catch (e) {
      if (alive.current && version === requestVersion.current) {
        setMessages(previous);
        setDraft("");
        if (controller.signal.aborted) setNotice(kk.guide4.stopped);
        else setError(userError(e));
        if (!regenerate) setQuestion(text);
      }
    } finally {
      if (version === requestVersion.current) pending.current = false;
      if (alive.current && version === requestVersion.current) {
        setBusy(false);
        if (final) void loadHistory();
        input.current?.focus();
      }
    }
  }
  return (
    <FeaturePage
      title={kk.nav.aiGuide}
      subtitle={kk.guide4.intro}
      actions={
        <button className="button secondary" disabled={busy} onClick={reset}>
          <Plus size={16} />
          {kk.guide4.newChat}
        </button>
      }
    >
      <div className="feature-service">
        <span
          className={"feature-service-dot " + (service.ready ? "ready" : "")}
        />
        <span role="status">
          {service.error
            ? kk.featurePages.serverOff
            : service.configured === null
              ? kk.featurePages.checking
              : service.configured
                ? kk.featurePages.providerReady
                : kk.featurePages.providerOff}
        </span>
        <button className="feature-text-button" onClick={service.retry}>
          {kk.account.retry}
        </button>
      </div>
      <p className="feature-device-note">
        {historyReady ? kk.guide4.cloudHistory : kk.guide4.historyChecking}
      </p>
      {historyError && (
        <p className="feature-error" role="alert">
          {historyError}
        </p>
      )}
      <div className="feature-chat-layout guide-layout">
        <section className="feature-chat">
          <div
            className="feature-chat-messages"
            ref={box}
            onScroll={() => {
              const b = box.current;
              if (b)
                stick.current =
                  b.scrollHeight - b.scrollTop - b.clientHeight < 100;
            }}
            role="log"
            aria-label={kk.nav.aiGuide}
          >
            {messages.length ? (
              messages.map((m, i) => (
                <article className={"feature-message " + m.role} key={i}>
                  <span className="feature-message-author">
                    {m.role === "user"
                      ? kk.featurePages.you
                      : kk.featurePages.assistant}
                  </span>
                  <SafeMarkdown text={m.text} />
                  {m.result && (
                    <GuideResults answer={m.result} categories={categories} />
                  )}
                  {m.role === "assistant" && (
                    <div className="guide-actions">
                      <button
                        className="feature-text-button"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(m.text)
                            .then(() => setNotice(kk.guide4.copied))
                            .catch(() => setError(kk.guide4.copyError))
                        }
                      >
                        <Copy size={14} />
                        {kk.guide4.copy}
                      </button>
                      {i === messages.length - 1 && (
                        <button
                          disabled={
                            busy || !historyReady || !consent || !service.ready
                          }
                          className="feature-text-button"
                          onClick={() => void send(true)}
                        >
                          <RefreshCw size={14} />
                          {kk.guide4.regenerate}
                        </button>
                      )}
                      <small>{kk.guide4.notice}</small>
                    </div>
                  )}
                </article>
              ))
            ) : (
              <div className="feature-chat-empty">
                <h2>{kk.guide4.welcome}</h2>
                <div>
                  {kk.guide4.questions.map((q) => (
                    <button
                      key={q}
                      onClick={() => {
                        setQuestion(q);
                        if (q === kk.guide4.questions[0]) setDays(7);
                        input.current?.focus();
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {busy && (
              <article className="feature-message assistant" aria-busy="true">
                <small>{draft ? kk.guide4.draft : kk.guide4.busy}</small>
                <SafeMarkdown text={draft} />
              </article>
            )}
            {error && (
              <p className="feature-error" role="alert">
                {error}
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
            <div ref={end} />
          </div>
          <form
            className="feature-chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="visually-hidden" htmlFor="guide4-message">
              {kk.guide.question}
            </label>
            <div>
              <textarea
                ref={input}
                id="guide4-message"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={2000}
                rows={2}
                placeholder={kk.guide4.placeholder}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              {busy ? (
                <button
                  type="button"
                  aria-label={kk.guide4.stop}
                  onClick={(e) => {
                    e.preventDefault();
                    cancelCurrent.current?.();
                  }}
                >
                  <Square size={18} />
                </button>
              ) : (
                <button
                  aria-label={kk.guide4.send}
                  disabled={
                    !service.ready ||
                    !historyReady ||
                    !consent ||
                    question.trim().length < 3
                  }
                >
                  <Send size={20} />
                </button>
              )}
            </div>
            <AIConsent value={consent} onChange={setConsent} />
          </form>
        </section>
        <aside className="feature-chat-sidebar guide-controls">
          <h2>{kk.guide4.history}</h2>
          <button
            className="feature-text-button"
            disabled={busy}
            onClick={() => void syncHistory()}
          >
            {kk.guide4.sync}
          </button>
          <select
            aria-label={kk.guide4.history}
            disabled={busy}
            value={conversation}
            onChange={(e) => {
              if (e.target.value) void open(e.target.value);
              else reset();
            }}
          >
            <option value="">{kk.guide4.newChat}</option>
            {history.map((h) => (
              <option value={h.id} key={h.id}>
                {h.title}
              </option>
            ))}
          </select>
          {conversation && (
            <>
              <input
                aria-label={kk.guide4.title}
                value={title}
                maxLength={100}
                onChange={(e) => setTitle(e.target.value)}
              />
              <div className="guide-actions">
                <button
                  className="feature-text-button"
                  disabled={busy || !title.trim()}
                  onClick={() => void edit("rename")}
                >
                  {kk.guide4.rename}
                </button>
                <button
                  className="feature-text-button"
                  disabled={busy}
                  onClick={() => void edit("delete")}
                >
                  {kk.guide4.delete}
                </button>
              </div>
            </>
          )}
          <label>
            {kk.guide4.days}
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={0}>{kk.guide4.consultation}</option>
              {Array.from({ length: 14 }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kk.guide4.country}
            <input
              value={country}
              maxLength={100}
              onChange={(e) => setCountry(e.target.value)}
            />
          </label>
          <label>
            {kk.guide4.city}
            <input
              value={city}
              maxLength={200}
              onChange={(e) => setCity(e.target.value)}
            />
          </label>
          <label>
            {kk.guide4.category}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">{kk.guide4.allCategories}</option>
              {categories.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kk.guide4.interests}
            <input
              value={interests}
              maxLength={300}
              onChange={(e) => setInterests(e.target.value)}
            />
          </label>
          <label className="guide-check">
            <input
              type="checkbox"
              checked={hidden}
              onChange={(e) => setHidden(e.target.checked)}
            />
            {kk.guide4.hidden}
          </label>
          <RecommendationsForm service={service} />
        </aside>
      </div>
    </FeaturePage>
  );
}
