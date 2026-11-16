// Compatibility export. All points now come from sourced Wikidata locations.
import coordinates from "../../../shared/data/coordinates.json";
export const demoPoints = Object.fromEntries(
  Object.entries(coordinates).map(([id, p]) => [id, [p.lat, p.lng]]),
);
