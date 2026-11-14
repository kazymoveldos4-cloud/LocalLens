import { useState } from "react";
import {
  AIAuthPanel,
  AIConsent,
  PlaceCards,
  useAIAction,
} from "../../components/AiControls";
import { aiRequest, type WildResult } from "../../lib/ai";

export function WildLensPage() {
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const action = useAIAction<WildResult>();
  return (
    <section className="section-page">
      <span className="eyebrow">WildLens · Gemini Vision</span>
      <h1>Узнайте место с одного взгляда</h1>
      <p className="lead">
        Сравните изображение с небольшим проверенным каталогом публичных
        объектов. Результат — гипотеза, не точная геопозиция.
      </p>
      <AIAuthPanel />
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (file)
            void action.run(async () => {
              if (file.size > 5 * 1024 * 1024)
                throw new Error("Максимальный размер — 5 MiB.");
              return aiRequest("wildlens/analyze", file, consent);
            });
        }}
      >
        <label>
          Изображение
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setConsent(false);
            }}
          />
        </label>
        <p>
          JPEG, PNG или WebP до 5 MiB, без анимации. Метаданные удаляются на
          сервере; файл не сохраняется.
        </p>
        <AIConsent value={consent} onChange={setConsent} image />
        <button
          className="button light"
          disabled={action.busy || !file || !consent}
        >
          {action.busy ? "Анализируем…" : "Проверить изображение"}
        </button>
        {action.error && (
          <p role="alert" className="ai-error">
            {action.error}
          </p>
        )}
      </form>
      {action.result && (
        <div className="ai-result" aria-live="polite">
          <h2>
            {action.result.identified
              ? "Возможное совпадение"
              : "Место не определено"}
          </h2>
          <PlaceCards
            places={action.result.matches.map((match) => match.place)}
          />
          {action.result.privacy_sensitive && (
            <p>Частные или чувствительные локации не определяются.</p>
          )}
          <small>{action.result.notice}</small>
        </div>
      )}
    </section>
  );
}
