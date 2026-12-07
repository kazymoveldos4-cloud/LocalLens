import photos from "../data/catalogPhotos.json";
import type { CatalogPlace } from "../../lib/catalog";
import type { Region } from "../data/destinations";
import { validPoint, type MapPoint } from "./data";

const regions: Record<string, Region> = {
  Жапония: "asia",
  "Оңтүстік Корея": "asia",
  Индонезия: "asia",
  Таиланд: "asia",
  Қазақстан: "asia",
  Сингапур: "asia",
  Түркия: "middleEast",
  Италия: "europe",
  Франция: "europe",
  Исландия: "europe",
  Норвегия: "europe",
  Испания: "europe",
  Ұлыбритания: "europe",
  АҚШ: "americas",
  Бразилия: "americas",
  Аустралия: "oceania",
  Japan: "asia",
  "South Korea": "asia",
  Indonesia: "asia",
  Thailand: "asia",
  Kazakhstan: "asia",
  Singapore: "asia",
  Turkey: "middleEast",
  Türkiye: "middleEast",
  Italy: "europe",
  France: "europe",
  Iceland: "europe",
  Norway: "europe",
  Spain: "europe",
  "United Kingdom": "europe",
  "United States": "americas",
  Brazil: "americas",
  Australia: "oceania",
};
export function catalogRegion(place: CatalogPlace): Region | undefined {
  return regions[place.country];
}
export function catalogPoint(place: CatalogPlace): MapPoint {
  const point: MapPoint = {
    id: "place:" + place.id,
    label: place.name,
    country: place.country,
    description: place.description,
    lat: place.latitude,
    lng: place.longitude,
    source: place.source_url,
    coordinateSource: place.coordinate_source_url,
    zoom: 13,
    image: (photos as Record<string, { image: string }>)[place.id]?.image,
  };
  // Deliberately no backendId: that field belongs only to the old AI/Python catalog.
  if (!validPoint(point)) throw Error();
  return point;
}
