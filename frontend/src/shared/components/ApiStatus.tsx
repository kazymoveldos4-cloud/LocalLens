import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { getHealth } from "../../lib/api";
import { isSupabaseConfigured } from "../../lib/supabase";
import { format, kk } from "../i18n";
export function ApiStatus() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [detail, setDetail] = useState(kk.status.loading);
  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    setDetail(kk.status.loading);
    getHealth(controller.signal)
      .then((health) => {
        if (controller.signal.aborted) return;
        setState("ok");
        setDetail(
          format(kk.status.detail, {
            version: health.version,
            status: health.supabase_configured
              ? kk.status.ready
              : kk.status.notReady,
          }),
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState("error");
        setDetail(kk.status.failure);
      });
    return () => controller.abort();
  }, [attempt]);
  return (
    <details className={`connection-status ${state}`}>
      <summary>
        <span className="status-dot" />
        <span role="status">{kk.status[state]}</span>
        <ChevronDown size={14} />
      </summary>
      <div className="connection-detail">
        <p>{detail}</p>
        <p>
          {format(kk.status.frontend, {
            status: isSupabaseConfigured ? kk.status.ready : kk.status.notReady,
          })}
        </p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          disabled={state === "loading"}
        >
          <RefreshCw size={13} />
          {kk.status.retry}
        </button>
      </div>
    </details>
  );
}
