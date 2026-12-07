import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "./runtime";

describe("API transport selection", () => {
  it("keeps Vite proxy in development", () =>
    expect(resolveApiBaseUrl("", true)).toBe(""));
  it("uses local Python without a proxy in a packaged build", () =>
    expect(resolveApiBaseUrl(undefined, false)).toBe("http://127.0.0.1:8001"));
  it("honors an explicit API origin", () =>
    expect(resolveApiBaseUrl("http://127.0.0.1:8123/", false)).toBe(
      "http://127.0.0.1:8123",
    ));
});
