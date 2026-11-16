import { kk, placeName } from "../i18n";
import {
  destinations,
  photoPath,
  type DestinationId,
} from "../data/destinations";
import coordinates from "../data/coordinates.json";
import type { Place } from "../../lib/ai";
export type MapPoint = {
  id: string;
  label: string;
  country?: string;
  lat: number;
  lng: number;
  source?: string;
  coordinateSource?: string;
  image?: string;
  description?: string;
  backendId?: string;
  zoom?: number;
};
export const safeURL = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
};
export function validPoint(value: unknown): value is MapPoint {
  if (!value || typeof value !== "object") return false;
  const p = value as MapPoint;
  return (
    typeof p.id === "string" &&
    p.id.length > 0 &&
    p.id.length <= 100 &&
    typeof p.label === "string" &&
    p.label.length > 0 &&
    p.label.length <= 200 &&
    Number.isFinite(p.lat) &&
    Math.abs(p.lat) <= 90 &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lng) <= 180 &&
    (!p.country ||
      (typeof p.country === "string" && p.country.length <= 100)) &&
    (!p.description ||
      (typeof p.description === "string" && p.description.length <= 3000)) &&
    (!p.backendId || typeof p.backendId === "string") &&
    (p.zoom === undefined ||
      (Number.isFinite(p.zoom) && p.zoom >= 2 && p.zoom <= 18)) &&
    (!p.source || safeURL(p.source)) &&
    (!p.coordinateSource || safeURL(p.coordinateSource)) &&
    (!p.image || /^\/images\/discovery\/[a-z-]+\.jpg$/.test(p.image))
  );
}
export const worldPoints: MapPoint[] = destinations.map((d) => {
  const copy = kk.discovery.destinations[d.id],
    pos = coordinates[d.id];
  return {
    id: d.id,
    label: copy.city,
    country: copy.country,
    lat: pos.lat,
    lng: pos.lng,
    source: d.source,
    coordinateSource: pos.source,
    image: photoPath(d),
    description: copy.description,
    zoom: ["bali", "lofoten"].includes(d.id) ? 9 : 11.5,
  };
});
export function fromPlace(place: Place): MapPoint | null {
  const p = {
    id: place.id,
    backendId: place.id,
    label: placeName(place),
    country: place.country === "Kazakhstan" ? kk.places.country : place.country,
    lat: place.latitude,
    lng: place.longitude,
    source: place.source_url,
    coordinateSource: place.coordinate_source_url,
    zoom: 12,
  };
  return validPoint(p) ? p : null;
}
export type EventCategory =
  "concerts" | "festivals" | "sports" | "culture" | "exhibitions";
export type EventId = keyof typeof kk.featurePages.eventRecords;
export type DemoEvent = {
  id: EventId;
  categories: EventCategory[];
  source: string;
  photo: DestinationId;
  date: null;
};
export const demoEvents: DemoEvent[] = [
  {
    id: "jazz",
    categories: ["concerts", "festivals"],
    source: "https://www.montreuxjazzfestival.com/en/",
    photo: "lauterbrunnen",
    date: null,
  },
  {
    id: "fringe",
    categories: ["festivals", "culture"],
    source: "https://www.edfringe.com/",
    photo: "lofoten",
    date: null,
  },
  {
    id: "wimbledon",
    categories: ["sports"],
    source: "https://www.wimbledon.com/",
    photo: "venice",
    date: null,
  },
  {
    id: "biennale",
    categories: ["exhibitions", "culture"],
    source: "https://www.labiennale.org/en",
    photo: "venice",
    date: null,
  },
  {
    id: "music",
    categories: ["concerts", "culture"],
    source: "https://www.labiennale.org/en",
    photo: "venice",
    date: null,
  },
];
export const cultureDestinations = [
  "kyoto",
  "venice",
  "seoul",
  "bali",
] as const;
