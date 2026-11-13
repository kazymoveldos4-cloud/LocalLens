import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getHealth } from "../lib/api";
export function ApiStatus() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [detail, setDetail] = useState("Проверяем соединение…");
  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    setDetail("Проверяем соединение…");
    getHealth(controller.signal)
      .then((health) => {
        if (controller.signal.aborted) return;
        setState("ok");
        setDetail(
          `FastAPI ${health.version} · Supabase ${health.supabase_configured ? "настроен" : "не настроен"}`,
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState("error");
        setDetail("Проверьте запуск backend и адрес сервера.");
      });
    return () => controller.abort();
  }, [attempt]);
  return (
    <div className={`api-status ${state}`} role="status">
      <span className="status-dot" />
      <div>
        <strong>
          {state === "ok"
            ? "Backend подключён"
            : state === "loading"
              ? "Подключение к backend"
              : "Backend недоступен"}
        </strong>
        <small>{detail}</small>
      </div>
      <button
        className="icon-button"
        onClick={() => setAttempt((x) => x + 1)}
        aria-label="Повторить проверку API"
        disabled={state === "loading"}
      >
        <RefreshCw size={16} />
      </button>
    </div>
  );
}
