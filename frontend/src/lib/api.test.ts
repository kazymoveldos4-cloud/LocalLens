import { kk } from "../shared/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getHealth } from "./api";
afterEach(() => vi.unstubAllGlobals());
describe("health API contract", () => {
  it("accepts the backend response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "locallens-api",
            version: "0.1.0",
            supabase_configured: false,
          }),
        ),
      ),
    );
    expect((await getHealth()).status).toBe("ok");
  });
  it("rejects HTTP failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 503 })),
    );
    await expect(getHealth()).rejects.toThrow("503");
  });
  it("rejects an unexpected payload", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
    await expect(getHealth()).rejects.toThrow(kk.errors.invalidApi);
  });
});
