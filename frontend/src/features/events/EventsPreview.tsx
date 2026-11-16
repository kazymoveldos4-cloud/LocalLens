import { useState } from "react";
import {
  CalendarDays,
  Music,
  PartyPopper,
  Trophy,
  Landmark,
} from "lucide-react";
import { kk } from "../../shared/i18n";
export function EventsPreview({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const [category, setCategory] =
    useState<keyof typeof kk.travel.events>("concerts");
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const categories = [
    { id: "concerts", icon: Music },
    { id: "festivals", icon: PartyPopper },
    { id: "sports", icon: Trophy },
    { id: "culture", icon: Landmark },
  ] as const;
  return (
    <section className="events-preview" aria-labelledby="events-heading">
      <div className="travel-section-heading">
        <Heading id="events-heading">{kk.travel.eventsTitle}</Heading>
        <span className="development-badge">{kk.travel.development}</span>
      </div>
      <div className="event-filters" aria-label={kk.travel.eventsLabel}>
        {categories.map(({ id, icon: Icon }) => (
          <button
            key={id}
            aria-pressed={category === id}
            onClick={() => setCategory(id)}
          >
            <Icon size={18} />
            {kk.travel.events[id]}
          </button>
        ))}
      </div>
      <div className="events-empty" role="status">
        <CalendarDays size={24} />
        <span>{kk.travel.events[category]}</span>
        <p>{kk.travel.eventsEmpty}</p>
      </div>
    </section>
  );
}
