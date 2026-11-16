import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { worldPoints } from "./data";
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => vi.resetModules());
const blank = () => ({
  version: 1 as const,
  places: [],
  events: [],
  routes: [],
});
describe("device library integrity", () => {
  it("validates coordinates, source URLs and route limits", async () => {
    const { parseLibrary } = await import("./library");
    expect(parseLibrary(null)).toEqual(blank());
    expect(
      parseLibrary(JSON.stringify({ ...blank(), places: [worldPoints[0]] }))
        .places,
    ).toHaveLength(1);
    for (const patch of [
      { lat: 91 },
      { lng: 181 },
      { zoom: Infinity },
      { source: "javascript:alert(1)" },
      { image: "https://tracker.invalid/pixel.jpg" },
    ])
      expect(() =>
        parseLibrary(
          JSON.stringify({
            ...blank(),
            places: [{ ...worldPoints[0], ...patch }],
          }),
        ),
      ).toThrow();
    expect(() =>
      parseLibrary(
        JSON.stringify({
          ...blank(),
          routes: [
            {
              id: "r",
              title: "Trip",
              days: Array.from({ length: 15 }, () => ({ id: "d", stops: [] })),
            },
          ],
        }),
      ),
    ).toThrow();
  });
  it("does not report saved state when persistence fails", async () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw Error("quota");
        },
      },
      addEventListener: vi.fn(),
    });
    const store = await import("./library");
    expect(store.togglePlace(worldPoints[0])).toBe(false);
    expect(store.getLibrary().data.places).toEqual([]);
    expect(store.getLibrary().error).toBe("persist");
  });
  it("preserves corrupt data instead of replacing it", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: () => "{bad json", setItem },
      addEventListener: vi.fn(),
    });
    const store = await import("./library");
    expect(store.getLibrary().error).toBe("invalid");
    expect(store.togglePlace(worldPoints[0])).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });
  it("persists places, events and multi-day routes together", async () => {
    let raw: string | null = null;
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => raw,
        setItem: (_key: string, value: string) => {
          raw = value;
        },
      },
      addEventListener: vi.fn(),
    });
    const store = await import("./library");
    expect(store.togglePlace(worldPoints[0])).toBe(true);
    expect(store.toggleEvent("jazz")).toBe(true);
    expect(
      store.saveRoute({
        id: "r",
        title: "Сапар",
        days: [
          { id: "1", stops: [worldPoints[1]] },
          { id: "2", stops: [] },
        ],
      }),
    ).toBe(true);
    expect(store.parseLibrary(raw)).toMatchObject({
      places: [{ id: worldPoints[0].id }],
      events: ["jazz"],
      routes: [{ id: "r" }],
    });
    expect(store.togglePlace(worldPoints[0])).toBe(true);
    expect(store.getLibrary().data.places).toEqual([]);
  });
});
