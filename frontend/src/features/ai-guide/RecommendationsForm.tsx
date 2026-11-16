import { useState } from "react";
import { kk } from "../../shared/i18n";
import { aiRequest, type RecommendationResult } from "../../lib/ai";
import {
  AIConsent,
  PlaceCards,
  useAIAction,
} from "../../shared/components/AiControls";
import type { useService } from "../../shared/features/useService";
export function RecommendationsForm({
  service,
}: {
  service: ReturnType<typeof useService>;
}) {
  const [interest, setInterest] = useState("culture"),
    [preferences, setPreferences] = useState(""),
    [personalize, setPersonalize] = useState(false),
    [consent, setConsent] = useState(false);
  const action = useAIAction<RecommendationResult>();
  return (
    <details className="feature-recommend-form">
      <summary>{kk.guide.recommendTitle}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(() =>
            aiRequest<RecommendationResult>("recommendations", {
              interests: [interest],
              preferences,
              personalize,
              external_processing_consent: consent,
            }),
          );
        }}
      >
        <label>
          {kk.guide.interest}
          <select
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
          >
            {Object.entries(kk.guide.interests).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {kk.guide.preferences}
          <textarea
            value={preferences}
            maxLength={500}
            onChange={(e) => setPreferences(e.target.value)}
            placeholder={kk.guide.preferencesPlaceholder}
          />
        </label>
        <label className="feature-checkbox">
          <input
            type="checkbox"
            checked={personalize}
            disabled={!service.configured}
            onChange={(e) => setPersonalize(e.target.checked)}
          />
          {kk.featurePages.personalize}
        </label>
        {personalize && <AIConsent value={consent} onChange={setConsent} />}
        <button
          className="button secondary"
          disabled={
            !service.signedIn || action.busy || (personalize && !consent)
          }
        >
          {action.busy ? kk.guide.selecting : kk.guide.recommend}
        </button>
      </form>
      {action.error && (
        <p className="feature-error" role="alert">
          {action.error}
        </p>
      )}
      {action.result && (
        <div className="feature-recommend-result" aria-live="polite">
          <PlaceCards places={action.result.items.map((i) => i.place)} />
          {action.result.personalization && (
            <p>{action.result.personalization}</p>
          )}
          {action.result.ai_warning && <small>{kk.guide.fallback}</small>}
        </div>
      )}
    </details>
  );
}
