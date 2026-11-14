import { useState } from "react";
import {
  AIAuthPanel,
  AIConsent,
  PlaceCards,
  useAIAction,
} from "../../components/AiControls";
import {
  aiRequest,
  type GuideResult,
  type RecommendationResult,
} from "../../lib/ai";

export function AiGuidePage() {
  const [question, setQuestion] = useState("");
  const [consent, setConsent] = useState(false);
  const [interest, setInterest] = useState("culture");
  const [preferences, setPreferences] = useState("");
  const [recConsent, setRecConsent] = useState(false);
  const guide = useAIAction<GuideResult>();
  const rec = useAIAction<RecommendationResult>();
  return (
    <section className="section-page">
      <span className="eyebrow">AI Guide · Gemini</span>
      <h1>Спросите AI-гида</h1>
      <p className="lead">
        Советы о путешествиях и персональные идеи на основе проверенного
        каталога. Пока в нём два публичных объекта Казахстана.
      </p>
      <AIAuthPanel />
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          void guide.run(() =>
            aiRequest("ai-guide/ask", {
              question,
              external_processing_consent: consent,
            }),
          );
        }}
      >
        <label>
          Ваш вопрос
          <textarea
            minLength={3}
            maxLength={2000}
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Как подготовиться к культурной поездке?"
          />
        </label>
        <AIConsent value={consent} onChange={setConsent} />
        <button className="button light" disabled={guide.busy || !consent}>
          {guide.busy ? "Гид думает…" : "Спросить гида"}
        </button>
        {guide.error && (
          <p className="ai-error" role="alert">
            {guide.error}
          </p>
        )}
      </form>
      {guide.result && (
        <div className="ai-result" aria-live="polite">
          <p className="ai-prose">{guide.result.answer}</p>
          <PlaceCards places={guide.result.places} />
          <small>{guide.result.notice}</small>
        </div>
      )}
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          void rec.run(() =>
            aiRequest("recommendations", {
              interests: [interest],
              preferences,
              external_processing_consent: recConsent,
            }),
          );
        }}
      >
        <h2>Подберите своё направление</h2>
        <label>
          Что вам интересно?
          <select
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
          >
            <option value="culture">Культура</option>
            <option value="history">История</option>
            <option value="architecture">Архитектура</option>
            <option value="outdoors">На природе</option>
          </select>
        </label>
        <label>
          Предпочтения
          <textarea
            maxLength={500}
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
            placeholder="Хочу больше узнать об архитектуре"
          />
        </label>
        <AIConsent value={recConsent} onChange={setRecConsent} />
        <button className="button light" disabled={rec.busy || !recConsent}>
          {rec.busy ? "Подбираем…" : "Подобрать места"}
        </button>
        {rec.error && (
          <p className="ai-error" role="alert">
            {rec.error}
          </p>
        )}
      </form>
      {rec.result && (
        <div className="ai-result" aria-live="polite">
          <PlaceCards places={rec.result.items.map((item) => item.place)} />
          <p className="ai-prose">{rec.result.personalization}</p>
          {rec.result.ai_warning && (
            <p>Подборка готова. Персонализация AI сейчас недоступна.</p>
          )}
          <small>{rec.result.notice}</small>
        </div>
      )}
    </section>
  );
}
