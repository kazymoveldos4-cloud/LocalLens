import { kk } from "../i18n";
import { AIAuthPanel } from "../components/AiControls";
import { RefreshCw } from "lucide-react";
import type { useService } from "./useService";
export function ServicePanel({
  service,
}: {
  service: ReturnType<typeof useService>;
}) {
  return (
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
      <button
        className="icon-button"
        aria-label={kk.featurePages.retry}
        onClick={service.retry}
      >
        <RefreshCw size={14} />
      </button>
      <details>
        <summary>{kk.featurePages.auth}</summary>
        <AIAuthPanel />
      </details>
    </div>
  );
}
