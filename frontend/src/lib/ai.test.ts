import { kk } from "../shared/i18n";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
vi.mock("./supabase", () => ({ supabase: { auth: { getSession: vi.fn() } } }));
import { supabase } from "./supabase";
import { aiRequest } from "./ai";

beforeEach(() => {
  vi.mocked(supabase!.auth.getSession).mockResolvedValue({
    data: { session: { access_token: "test-session-only" } as Session },
    error: null,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
describe("AI requests use backend authentication", () => {
  it("sends a session JWT to FastAPI", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"answer":"ok"}'));
    vi.stubGlobal("fetch", fetch);
    await aiRequest("ai-guide/ask", {
      question: "Travel?",
      external_processing_consent: true,
    });
    const [url, options] = fetch.mock.calls[0];
    expect(url.endsWith("/api/ai-guide/ask")).toBe(true);
    expect(options.headers.Authorization).toBe("Bearer test-session-only");
    expect(options.headers["Content-Type"]).toBe("application/json");
  });
  it("does not call the backend without a session", async () => {
    vi.mocked(supabase!.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(aiRequest("ai-guide/ask", {})).rejects.toThrow(
      kk.errors.loginFirst,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sends raw image bytes and explicit consent", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    const file = new File([new Uint8Array([1, 2])], "input.png", {
      type: "image/png",
    });
    await aiRequest("wildlens/analyze", file, true);
    expect(fetch.mock.calls[0][1].body).toBe(file);
    expect(fetch.mock.calls[0][1].headers["X-AI-Consent"]).toBe("true");
  });
  it("shows retry time without provider details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("private provider text", {
          status: 429,
          headers: { "Retry-After": "12" },
        }),
      ),
    );
    await expect(aiRequest("ai-guide/ask", {})).rejects.toThrow("12");
  });
});
