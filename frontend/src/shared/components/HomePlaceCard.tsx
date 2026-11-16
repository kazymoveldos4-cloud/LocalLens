import { ArrowUpRight, BadgeCheck } from "lucide-react";
import type { Place } from "../../lib/ai";
import { format, kk, placeName } from "../i18n";
export function HomePlaceCard({ place }: { place: Place }) {
  const entry = kk.places[place.id as keyof typeof kk.places];
  return (
    <article className="home-place-card">
      <div className="home-place-meta">
        <span>{kk.places.country}</span>
        <BadgeCheck size={17} aria-hidden="true" />
      </div>
      <h3>{placeName(place)}</h3>
      {typeof entry === "object" && <p>{entry.category}</p>}
      <a
        href={place.source_url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={format(kk.home.placeOpen, { name: placeName(place) })}
      >
        {kk.common.source}
        <ArrowUpRight size={17} />
      </a>
    </article>
  );
}
