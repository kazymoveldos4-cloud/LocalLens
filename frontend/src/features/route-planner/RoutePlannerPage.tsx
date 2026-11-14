import { useEffect, useState } from "react";
import {
  AIAuthPanel,
  AIConsent,
  PlaceCards,
  useAIAction,
} from "../../components/AiControls";
import {
  aiRequest,
  loadPlaces,
  type Place,
  type RouteResult,
} from "../../lib/ai";

export function RoutePlannerPage() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [explain, setExplain] = useState(true);
  const [consent, setConsent] = useState(false);
  const action = useAIAction<RouteResult>();
  useEffect(() => {
    let active = true;
    void loadPlaces()
      .then((items) => {
        if (active) setPlaces(items);
      })
      .catch(() => {
        if (active)
          setLoadError("Каталог недоступен. Проверьте подключение к серверу.");
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="section-page">
      <span className="eyebrow">Route Planner · Python + Gemini</span>
      <h1>Соберите свой маршрут</h1>
      <p className="lead">
        Python выбирает порядок точек и считает расстояние по прямой. Gemini
        может пояснить результат. Это не дорожная навигация и не расчёт времени
        в пути.
      </p>
      <AIAuthPanel />
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(() =>
            aiRequest("route-planner/plan", {
              place_ids: ids,
              explain,
              external_processing_consent: consent,
            }),
          );
        }}
      >
        <fieldset>
          <legend>Выберите места: первое отмеченное станет началом</legend>
          {places.map((place) => (
            <label className="ai-consent" key={place.id}>
              <input
                type="checkbox"
                checked={ids.includes(place.id)}
                onChange={(e) =>
                  setIds((current) =>
                    e.target.checked
                      ? [...current, place.id]
                      : current.filter((id) => id !== place.id),
                  )
                }
              />
              <span>{place.name}</span>
            </label>
          ))}
        </fieldset>
        {loadError && (
          <p role="alert" className="ai-error">
            {loadError}
          </p>
        )}
        <label className="ai-consent">
          <input
            type="checkbox"
            checked={explain}
            onChange={(e) => setExplain(e.target.checked)}
          />
          <span>Добавить пояснение Gemini</span>
        </label>
        {explain && <AIConsent value={consent} onChange={setConsent} />}
        <button
          className="button light"
          disabled={action.busy || ids.length < 2 || (explain && !consent)}
        >
          {action.busy ? "Рассчитываем…" : "Рассчитать порядок"}
        </button>
        {action.error && (
          <p role="alert" className="ai-error">
            {action.error}
          </p>
        )}
      </form>
      {action.result && (
        <div className="ai-result" aria-live="polite">
          <h2>Порядок остановок</h2>
          <ol>
            {action.result.stops.map((place) => (
              <li key={place.id}>{place.name}</li>
            ))}
          </ol>
          <p>
            Суммарно по прямой:{" "}
            {action.result.total_distance_km.toLocaleString("ru-RU")} км.
          </p>
          <p className="ai-prose">{action.result.explanation}</p>
          {action.result.ai_warning && (
            <p>Расчёт готов. Пояснение AI сейчас недоступно.</p>
          )}
          <PlaceCards places={action.result.stops} />
          <small>{action.result.notice}</small>
        </div>
      )}
    </section>
  );
}
