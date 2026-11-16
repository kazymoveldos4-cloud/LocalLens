import { format, kk, UiError } from "../shared/i18n";
import { resolveApiBaseUrl } from "./runtime";

export interface HealthResponse {
  status: "ok";
  service: "locallens-api";
  version: string;
  supabase_configured: boolean;
}
export const apiBaseUrl = resolveApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
  import.meta.env.DEV,
);
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl}/api/health`, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(8000)])
      : AbortSignal.timeout(8000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    throw new UiError(format(kk.errors.http, { status: response.status }));
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("status" in data) ||
    data.status !== "ok" ||
    !("service" in data) ||
    data.service !== "locallens-api" ||
    !("version" in data) ||
    typeof data.version !== "string" ||
    !("supabase_configured" in data) ||
    typeof data.supabase_configured !== "boolean"
  ) {
    throw new UiError(kk.errors.invalidApi);
  }
  return data as HealthResponse;
}
