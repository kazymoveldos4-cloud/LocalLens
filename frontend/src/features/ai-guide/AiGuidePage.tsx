import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, Plus, LoaderCircle, RefreshCw } from "lucide-react";
import { kk, invalidField, userError } from "../../shared/i18n";
import { aiRequest, type GuideResult } from "../../lib/ai";
import { AIConsent, PlaceCards } from "../../shared/components/AiControls";
import { FeaturePage } from "../../shared/features/FeatureUI";
import { useService } from "../../shared/features/useService";
import { ServicePanel } from "../../shared/features/ServicePanel";
import { RecommendationsForm } from "./RecommendationsForm";
type Message = {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  places?: GuideResult["places"];
  question?: string;
};
export function AiGuidePage() {
  const service = useService();
  const [messages, setMessages] = useState<Message[]>([]),
    [question, setQuestion] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null),
    end = useRef<HTMLDivElement>(null),
    alive = useRef(true),
    pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const box = end.current?.parentElement;
    box?.scrollTo({ top: box.scrollHeight, behavior: "instant" });
  }, [messages, busy]);
  async function send(value: string) {
    const text = value.trim();
    if (
      !service.ready ||
      !consent ||
      pending.current ||
      text.length < 3 ||
      text.length > 2000
    )
      return;
    pending.current = true;
    setBusy(true);
    setQuestion("");
    setMessages((rows) => [
      ...rows.slice(-38),
      { id: crypto.randomUUID(), role: "user", text },
    ]);
    try {
      const result = await aiRequest<GuideResult>("ai-guide/ask", {
        question: text,
        external_processing_consent: consent,
      });
      if (alive.current)
        setMessages((rows) => [
          ...rows,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: result.insufficient_evidence
              ? kk.guide.insufficient
              : result.answer,
            places: result.places,
          },
        ]);
    } catch (error) {
      if (alive.current)
        setMessages((rows) => [
          ...rows,
          {
            id: crypto.randomUUID(),
            role: "error",
            text: userError(error),
            question: text,
          },
        ]);
    } finally {
      pending.current = false;
      if (alive.current) {
        setBusy(false);
        input.current?.focus();
      }
    }
  }
  return (
    <FeaturePage
      title={kk.nav.aiGuide}
      subtitle={kk.featurePages.guideSubtitle}
      actions={
        <button
          className="button secondary"
          disabled={busy || !messages.length}
          onClick={() => setMessages([])}
        >
          <Plus size={16} />
          {kk.featurePages.newChat}
        </button>
      }
    >
      <ServicePanel service={service} />
      <div className="feature-chat-layout">
        <section className="feature-chat">
          <div
            className="feature-chat-messages"
            role="log"
            aria-label={kk.nav.aiGuide}
            aria-live="polite"
          >
            {messages.length ? (
              messages.map((message) => (
                <article
                  className={"feature-message " + message.role}
                  key={message.id}
                >
                  <span className="feature-message-author">
                    {message.role === "user"
                      ? kk.featurePages.you
                      : message.role === "assistant"
                        ? kk.featurePages.assistant
                        : kk.featurePages.requestError}
                  </span>
                  <p role={message.role === "error" ? "alert" : undefined}>
                    {message.text}
                  </p>
                  {message.places && <PlaceCards places={message.places} />}
                  {message.role === "assistant" && (
                    <small>{kk.common.aiNotice}</small>
                  )}
                  {message.role === "error" && message.question && (
                    <button
                      className="feature-text-button"
                      disabled={busy || !service.ready || !consent}
                      onClick={() => void send(message.question!)}
                    >
                      <RefreshCw size={14} />
                      {kk.featurePages.retryQuestion}
                    </button>
                  )}
                </article>
              ))
            ) : (
              <div className="feature-chat-empty">
                <span>
                  <Sparkles size={29} />
                </span>
                <h2>{kk.featurePages.chatEmpty}</h2>
                <div>
                  {kk.featurePages.questions.map((text) => (
                    <button
                      key={text}
                      onClick={() => {
                        setQuestion(text);
                        input.current?.focus();
                      }}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {busy && (
              <div className="feature-chat-pending" role="status">
                <LoaderCircle className="feature-spin" size={17} />
                {kk.featurePages.pending}
              </div>
            )}
            <div ref={end} />
          </div>
          <form
            className="feature-chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send(question);
            }}
          >
            <label className="visually-hidden" htmlFor="guide-chat-question">
              {kk.guide.question}
            </label>
            <div>
              <textarea
                ref={input}
                id="guide-chat-question"
                minLength={3}
                maxLength={2000}
                required
                rows={2}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={kk.featurePages.chatPlaceholder}
                onInvalid={(e) => invalidField(e.currentTarget)}
                onInput={(e) => e.currentTarget.setCustomValidity("")}
              />
              <button
                aria-label={kk.featurePages.ask}
                disabled={
                  !service.ready ||
                  !consent ||
                  busy ||
                  question.trim().length < 3
                }
              >
                <Send size={20} />
              </button>
            </div>
            <AIConsent value={consent} onChange={setConsent} />
            <small>{kk.featurePages.sessionHistory}</small>
          </form>
        </section>
        <aside className="feature-chat-sidebar">
          {messages.length > 0 && (
            <>
              <h2>{kk.featurePages.chatExamples}</h2>
              {kk.featurePages.questions.map((text) => (
                <button
                  className="feature-suggestion"
                  key={text}
                  onClick={() => {
                    setQuestion(text);
                    input.current?.focus();
                  }}
                >
                  {text}
                </button>
              ))}
            </>
          )}
          <RecommendationsForm service={service} />
        </aside>
      </div>
    </FeaturePage>
  );
}
