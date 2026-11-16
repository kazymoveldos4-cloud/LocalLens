import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  Send,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";
import { apiBaseUrl } from "../../../../lib/api";
import { supabase } from "../../../../lib/supabase";
import { aiRequest, type GuideResult } from "../../../../lib/ai";
import {
  useAIAction,
  PlaceCards,
} from "../../../../shared/components/AiControls";
import { kk, invalidField } from "../../../../shared/i18n";
export function CompactAIGuide() {
  const copy = kk.mapFirst;
  const [collapsed, setCollapsed] = useState(false);
  const [question, setQuestion] = useState("");
  const [consent, setConsent] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [signedIn, setSignedIn] = useState(false);
  const guide = useAIAction<GuideResult>();
  const textarea = useRef<HTMLTextAreaElement>(null);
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
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(Boolean(session));
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    setConfigured(null);
    setStatusError(false);
    void fetch(apiBaseUrl + "/api/ai/status", {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data: unknown = await response.json();
        if (
          !data ||
          typeof data !== "object" ||
          !("configured" in data) ||
          typeof data.configured !== "boolean"
        )
          throw Error();
        if (active) setConfigured(data.configured);
      })
      .catch(() => {
        if (active) setStatusError(true);
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [attempt]);
  const ready = configured === true && signedIn;
  const status = statusError
    ? copy.statusUnavailable
    : configured === null
      ? copy.statusChecking
      : !configured
        ? copy.unconfigured
        : !supabase
          ? copy.statusAuthMissing
          : !signedIn
            ? copy.statusLogin
            : copy.statusReady;
  return (
    <section
      className={"compact-ai " + (collapsed ? "is-collapsed" : "")}
      aria-label={copy.ai}
    >
      <div className="compact-ai-heading">
        <span className="compact-ai-symbol">
          <Sparkles size={17} />
        </span>
        <button
          className="compact-ai-toggle"
          aria-label={collapsed ? copy.expand : copy.collapse}
          aria-expanded={!collapsed}
          aria-controls="compact-ai-body"
          onClick={() => {
            setCollapsed((v) => !v);
            if (collapsed)
              requestAnimationFrame(() => textarea.current?.focus());
          }}
        >
          <strong>{copy.ai}</strong>
          <span className="compact-ai-status">{status}</span>
          {collapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>
      <div id="compact-ai-body" hidden={collapsed}>
        {guide.result && (
          <div className="compact-ai-answer" aria-live="polite">
            <p>
              {guide.result.insufficient_evidence
                ? kk.guide.insufficient
                : guide.result.answer}
            </p>
            <PlaceCards places={guide.result.places} />
            <small>{kk.common.aiNotice}</small>
          </div>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready || !consent || guide.busy || question.trim().length < 3)
              return;
            void guide.run(() =>
              aiRequest<GuideResult>("ai-guide/ask", {
                question: question.trim(),
                external_processing_consent: consent,
              }),
            );
          }}
        >
          <label className="visually-hidden" htmlFor="compact-ai-question">
            {copy.aiQuestion}
          </label>
          <div className="compact-ai-input">
            <textarea
              ref={textarea}
              id="compact-ai-question"
              placeholder={copy.placeholder}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              minLength={3}
              maxLength={2000}
              rows={1}
              required
              onInvalid={(e) => invalidField(e.currentTarget)}
              onInput={(e) => e.currentTarget.setCustomValidity("")}
            />
            <button
              className="compact-ai-send"
              aria-label={guide.busy ? copy.thinking : copy.send}
              title={
                !ready ? status : !consent ? copy.consentRequired : copy.send
              }
              disabled={
                !ready || !consent || guide.busy || question.trim().length < 3
              }
            >
              <Send size={18} />
            </button>
          </div>
          {ready && (
            <label className="compact-ai-consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>{copy.aiConsent}</span>
            </label>
          )}
        </form>
        {guide.error && (
          <p className="compact-ai-error" role="alert">
            {guide.error}
          </p>
        )}
        <div className="compact-ai-footer">
          {!ready && (statusError || configured !== null) && (
            <button
              aria-label={copy.retryAI}
              onClick={() => setAttempt((v) => v + 1)}
            >
              <RefreshCw size={13} />
              {kk.common.retry}
            </button>
          )}
          {!ready && (
            <Link to="/ai-guide">
              {copy.openGuide}
              <ArrowUpRight size={12} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
