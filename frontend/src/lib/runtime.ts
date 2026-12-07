export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function resolveApiBaseUrl(
  configured: string | undefined,
  development: boolean,
): string {
  if (configured?.trim()) return configured.trim().replace(/\/$/, "");
  // Vite handles /api during dev; the packaged UI has no proxy.
  return development ? "" : "http://127.0.0.1:8001";
}
