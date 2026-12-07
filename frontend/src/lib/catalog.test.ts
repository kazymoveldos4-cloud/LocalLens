import { readFileSync } from "node:fs";
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  getCatalog,
  getCatalogCategories,
  getCatalogPlace,
  parseCatalogPlace,
} from "./catalog";
import { loadPlaces } from "./ai";
import { catalogPoint } from "../shared/features/catalogData";
import { kk } from "../shared/i18n";
const fixture = JSON.parse(
  readFileSync(
    new URL("../../../backend/data/places.v1.json", import.meta.url),
    "utf8",
  ),
);
const row = fixture.places[0];
afterEach(() => vi.unstubAllGlobals());
function response(places: unknown[], source = "supabase") {
  return new Response(JSON.stringify({ places, source }));
}
describe("UUID catalog contract", () => {
  it("uses only the database endpoint and safely encodes filters", async () => {
    const fetch = vi.fn().mockResolvedValue(response([row]));
    vi.stubGlobal("fetch", fetch);
    const result = await getCatalog({
      q: " Токио ",
      country: "Жапония",
      category_id: row.category_id,
      hidden_gem: true,
    });
    expect(result).toHaveLength(1);
    const url = new URL(fetch.mock.calls[0][0], "https://local.test");
    expect(url.pathname).toBe("/api/places");
    expect(url.searchParams.get("q")).toBe("Токио");
    expect(url.searchParams.get("hidden_gem")).toBe("true");
    expect(url.searchParams.get("country")).toBe("Жапония");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
  it("keeps database IDs away from legacy route calculation", async () => {
    const point = catalogPoint(parseCatalogPlace(row));
    expect(point.id).toBe("place:" + row.id);
    expect(point.backendId).toBeUndefined();
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ places: [] })));
    vi.stubGlobal("fetch", fetch);
    await loadPlaces();
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/catalog\/places$/);
  });
  it.each([
    { id: "unesco-1103" },
    { latitude: 91 },
    { longitude: NaN },
    { source_url: "javascript:alert(1)" },
    { is_public_landmark: false },
    { category_id: "culture" },
    { description: "x".repeat(4001) },
  ])("rejects malformed data or mixed identities %o", (patch) => {
    expect(() => parseCatalogPlace({ ...row, ...patch })).toThrow(
      kk.catalog.invalid,
    );
  });
  it("does not fall back to editorial records on provider failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 503 })),
    );
    await expect(getCatalog()).rejects.toThrow(kk.catalog.unavailable);
  });
  it("localizes network errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(getCatalog()).rejects.toThrow(kk.catalog.unavailable);
  });
  it("rejects curated snapshots as database responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response([row], "curated_snapshot")),
    );
    await expect(getCatalog()).rejects.toThrow(kk.catalog.invalid);
  });
  it("paginates and rejects repeated IDs across pages", async () => {
    const hundred = Array.from({ length: 100 }, (_, i) => ({
      ...row,
      id: "11111111-1111-4111-8111-" + String(i).padStart(12, "0"),
    }));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(hundred))
      .mockResolvedValueOnce(response([{ ...row }]));
    vi.stubGlobal("fetch", fetch);
    expect(await getCatalog()).toHaveLength(101);
    expect(
      new URL(fetch.mock.calls[1][0], "https://local.test").searchParams.get(
        "offset",
      ),
    ).toBe("100");
    fetch
      .mockReset()
      .mockResolvedValueOnce(response(hundred))
      .mockResolvedValueOnce(response([hundred[0]]));
    await expect(getCatalog()).rejects.toThrow(kk.catalog.invalid);
  });
  it("rejects unsafe filter grammar before any request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(getCatalog({ q: "x),is_published.eq.false" })).rejects.toThrow(
      kk.catalog.searchError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("validates details and categories", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(row)))
      .mockResolvedValueOnce(new Response(JSON.stringify(fixture.categories)));
    vi.stubGlobal("fetch", fetch);
    expect((await getCatalogPlace(parseCatalogPlace(row).id)).id).toBe(row.id);
    expect(await getCatalogCategories()).toHaveLength(3);
  });
});
