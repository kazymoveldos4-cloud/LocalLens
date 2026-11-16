import { describe, expect, it } from "vitest";
import {
  destinations,
  filterDestinations,
  recommendations,
  photoPath,
  photoSource,
} from "./destinations";
import { kk } from "../../../shared/i18n";
import fs from "node:fs";
describe("international editorial discovery", () => {
  it("filters by region and normalized localized city/country without mutating the catalog", () => {
    expect(filterDestinations("  ВЕНЕЦИЯ  ", "all").map((d) => d.id)).toEqual([
      "venice",
    ]);
    expect(filterDestinations("Жапония", "asia").map((d) => d.id)).toEqual([
      "kyoto",
    ]);
    expect(filterDestinations("Жапония", "europe")).toEqual([]);
    expect(filterDestinations("жоқ бағыт", "all")).toEqual([]);
    expect(destinations).toHaveLength(9);
  });
  it("selects only matching recommendations and does not invent an AI response", () => {
    for (const interest of ["culture", "nature", "city"] as const) {
      const items = recommendations(interest);
      expect(items).toHaveLength(2);
      expect(items.every((d) => d.interests.includes(interest))).toBe(true);
    }
    expect(recommendations("nature").map((d) => d.id)).not.toEqual(
      recommendations("city").map((d) => d.id),
    );
  });
  it("provides unique IDs, local photos, localized descriptions and source links for every card", () => {
    expect(new Set(destinations.map((d) => d.id)).size).toBe(
      destinations.length,
    );
    for (const d of destinations) {
      expect(
        kk.discovery.destinations[d.id].description.length,
      ).toBeGreaterThan(40);
      expect(fs.statSync("public" + photoPath(d)).size).toBeGreaterThan(10000);
      expect(new URL(d.source).protocol).toBe("https:");
      expect(new URL(photoSource(d)).hostname).toBe("www.pexels.com");
    }
  });
});
