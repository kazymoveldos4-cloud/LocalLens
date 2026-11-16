import { kk } from "../i18n";
export type DestinationId = keyof typeof kk.discovery.destinations;
export type Region =
  "all" | "asia" | "europe" | "middleEast" | "americas" | "oceania" | "africa";
export type Interest = "culture" | "nature" | "city";
export type Destination = {
  id: DestinationId;
  region: Exclude<Region, "all">;
  interests: Interest[];
  photoId: number;
  photoSlug: string;
  source: string;
};
export const destinations: Destination[] = [
  {
    id: "kyoto",
    region: "asia",
    interests: ["culture", "city"],
    photoId: 35098480,
    photoSlug: "traditional-japanese-temple-in-kyoto",
    source: "https://kyoto.travel/en/",
  },
  {
    id: "venice",
    region: "europe",
    interests: ["culture", "city"],
    photoId: 804954,
    photoSlug: "venice-italy",
    source: "https://www.italia.it/en/veneto/venice",
  },
  {
    id: "lauterbrunnen",
    region: "europe",
    interests: ["nature"],
    photoId: 18353597,
    photoSlug: "view-of-lauterbrunnen-in-swiss-alps",
    source: "https://www.myswitzerland.com/en/destinations/lauterbrunnen/",
  },
  {
    id: "vik",
    region: "europe",
    interests: ["nature"],
    photoId: 2457183,
    photoSlug: "photo-of-black-sand-beach",
    source:
      "https://www.south.is/en/travel-info/travel-blog/black-beach-reynisfjara",
  },
  {
    id: "seoul",
    region: "asia",
    interests: ["culture", "city"],
    photoId: 31743309,
    photoSlug: "traditional-korean-architecture-in-seoul",
    source: "https://english.seoul.go.kr/gyeongbokgung-palace-in-seoul/",
  },
  {
    id: "cappadocia",
    region: "asia",
    interests: ["nature", "culture"],
    photoId: 18012675,
    photoSlug: "balloons-floating-over-cappadocia",
    source: "https://cappadocia.goturkiye.com/",
  },
  {
    id: "bangkok",
    region: "asia",
    interests: ["city", "culture"],
    photoId: 26743899,
    photoSlug: "wat-benchamabophit-dusitwanaram-temple-in-bangkok-in-thailand",
    source:
      "https://www.tourismthailand.org/Destinations/Provinces/Bangkok/219",
  },
  {
    id: "bali",
    region: "asia",
    interests: ["nature", "culture"],
    photoId: 33720809,
    photoSlug: "lush-rice-terraces-in-bali-indonesia",
    source:
      "https://www.indonesia.travel/gb/en/travel-ideas/adventure/5-eye-soothing-rice-fields-you-should-visit-in-bali",
  },
  {
    id: "lofoten",
    region: "europe",
    interests: ["nature"],
    photoId: 34146952,
    photoSlug: "scenic-view-of-lofoten-beach-and-coastal-village",
    source:
      "https://www.visitnorway.com/places-to-go/northern-norway/the-lofoten-islands/",
  },
];
export const photoPath = (d: Destination) =>
  "/images/discovery/" + d.id + ".jpg";
export const photoSource = (d: Destination) =>
  "https://www.pexels.com/photo/" + d.photoSlug + "-" + d.photoId + "/";
export function filterDestinations(query: string, region: Region) {
  const normalized = query.trim().normalize("NFKC").toLocaleLowerCase("kk-KZ");
  return destinations.filter(
    (d) =>
      (region === "all" || d.region === region) &&
      [
        kk.discovery.destinations[d.id].country,
        kk.discovery.destinations[d.id].city,
        d.id,
      ].some((v) => v.toLocaleLowerCase("kk-KZ").includes(normalized)),
  );
}
export const recommendations = (interest: Interest) =>
  destinations.filter((d) => d.interests.includes(interest)).slice(0, 2);
