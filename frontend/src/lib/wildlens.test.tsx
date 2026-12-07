import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { kk } from "../shared/i18n";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const mock = vi.hoisted(() => ({
  owner: "00000000-0000-4000-8000-000000000001",
  session: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
}));
vi.mock("./auth", () => ({
  getAuth: () => ({
    session: mock.owner ? { user: { id: mock.owner } } : null,
  }),
  logout: mock.logout,
  useAuth: () => ({ ready: true, session: { user: { id: mock.owner } } }),
}));
vi.mock("./cloud", () => ({
  useCloud: () => ({
    places: [],
    trips: [],
    pending: [],
    loading: false,
    error: "",
  }),
  toggleCloudPlace: vi.fn(),
  refreshCloud: vi.fn(),
}));
import {
  parseSearch,
  parseHistory,
  analyzeImage,
  wildHistory,
  openSearch,
  deleteSearch,
  manualSearch,
} from "./wildlens";
import { WildLensResults } from "../features/wildlens/WildLensResults";
const place = JSON.parse(
  readFileSync(
    new URL("../../../backend/data/places.v1.json", import.meta.url),
    "utf8",
  ),
).places[0];
const result = {
  id: A,
  created_at: "2026-11-30T00:00:00Z",
  status: "completed" as const,
  result: {
    confidence: "medium" as const,
    privacy_sensitive: false,
    needs_more_info: false,
    clarification: "",
    observations: ["Тау"],
    hypotheses: [
      {
        name: place.name,
        country: place.country,
        region: "",
        category: "nature",
        reasoning: "Көрінетін белгілер",
        keywords: [],
        confidence: "medium" as const,
      },
    ],
  },
  place_ids: [place.id],
  places: [place],
};
const signal = () => new AbortController().signal;
beforeEach(() => {
  mock.owner = A;
  mock.session.mockResolvedValue({
    data: { session: { user: { id: A }, access_token: "test-only" } },
    error: null,
  });
  mock.logout.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
it("parses history and strict catalog coordinates", () => {
  expect(parseSearch(result).places[0].id).toBe(place.id);
  expect(parseHistory({ searches: [result] })).toHaveLength(1);
});
it.each([
  { place_ids: [B] },
  { places: [{ ...place, latitude: 999 }] },
  { place_ids: [place.id, place.id] },
  { result: { ...result.result, confidence: 90 } },
  { result: { ...result.result, privacy_sensitive: true } },
])("rejects malformed/unverified results %j", (patch) => {
  expect(() => parseSearch({ ...result, ...patch })).toThrow();
});
it("sends raw image, explicit consent, encoded Kazakh hint and JWT only to backend", async () => {
  const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
  vi.stubGlobal("fetch", f);
  const file = new File([new Uint8Array([137, 80, 78, 71])], "test.png", {
    type: "image/png",
  });
  await analyzeImage(file, "Тау", true, signal());
  const [url, options] = f.mock.calls[0];
  expect(url).toMatch(/\/api\/wildlens\/searches$/);
  expect(options.body).toBe(file);
  expect(options.headers["X-AI-Consent"]).toBe("true");
  expect(options.headers.Authorization).toBe("Bearer test-only");
  expect(
    new TextDecoder().decode(
      Uint8Array.from(atob(options.headers["X-WildLens-Hint"]), (c: string) =>
        c.charCodeAt(0),
      ),
    ),
  ).toBe("Тау");
});
it("never sends image without consent", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  await expect(
    analyzeImage(new File(["x"], "test.png"), "", false, signal()),
  ).rejects.toThrow();
  expect(f).not.toHaveBeenCalled();
});
it("requires account", async () => {
  mock.owner = "";
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  await expect(wildHistory(signal())).rejects.toThrow();
  expect(f).not.toHaveBeenCalled();
});
it("isolates account changes while a request is pending", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      mock.owner = B;
      return new Response(JSON.stringify(result));
    }),
  );
  await expect(openSearch(A, signal())).rejects.toThrow(
    kk.account.accountChanged,
  );
});
it("returns localized errors without provider bodies", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("SECRET internal", { status: 503 })),
  );
  await expect(openSearch(A, signal())).rejects.toThrow(
    kk.wildlens5.unavailable,
  );
});
it("does not retry provider failure", async () => {
  const f = vi.fn(async () => new Response("", { status: 429 }));
  vi.stubGlobal("fetch", f);
  await expect(wildHistory(signal())).rejects.toThrow(kk.wildlens5.quota);
  expect(f).toHaveBeenCalledTimes(1);
});
it("supports abort without retry", async () => {
  const control = new AbortController();
  const f = vi.fn(async () => {
    control.abort();
    throw new DOMException("", "AbortError");
  });
  vi.stubGlobal("fetch", f);
  await expect(wildHistory(control.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(f).toHaveBeenCalledTimes(1);
});
it("gets and deletes private history via the same owner session", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ searches: [result] })))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", f);
  expect(await wildHistory(signal())).toHaveLength(1);
  await deleteSearch(A, signal());
  expect(f.mock.calls[1][1].method).toBe("DELETE");
});
it("manual search is explicitly distinct from photo recognition", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ mode: "manual_catalog_search", places: [place] }),
        ),
    ),
  );
  expect(await manualSearch("Тау", signal())).toHaveLength(1);
});
it("renders escaped unverified hypotheses without map when no catalog matches", () => {
  const r = {
    ...result,
    places: [],
    place_ids: [],
    result: {
      ...result.result,
      hypotheses: [
        {
          ...result.result.hypotheses[0],
          name: "<script>test</script>",
        },
      ],
    },
  };
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <WildLensResults result={r} manual={null} />
    </MemoryRouter>,
  );
  expect(html).toContain(kk.wildlens5.hypotheses);
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("maplibregl");
});

it("rejects coordinates on an unknown result",()=>{
 expect(()=>parseSearch({...result,status:"unknown",result:{...result.result,confidence:"unknown"}})).toThrow();
});
