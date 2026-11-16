import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { kk } from "../../../shared/i18n";
import {
  recommendations,
  photoPath,
  type Interest,
  type Destination,
} from "../data/destinations";
export function Recommendations({
  onOpen,
}: {
  onOpen: (d: Destination) => void;
}) {
  const [interest, setInterest] = useState<Interest>("culture");
  const items = recommendations(interest);
  return (
    <section className="recommendations" aria-labelledby="recommend-title">
      <div className="recommend-intro">
        <span className="eyebrow">{kk.discovery.editorial}</span>
        <h2 id="recommend-title">{kk.discovery.recommendTitle}</h2>

        <div className="filter-pills" aria-label={kk.discovery.recommendTitle}>
          {(["culture", "nature", "city"] as const).map((value) => (
            <button
              key={value}
              aria-pressed={interest === value}
              onClick={() => setInterest(value)}
            >
              {kk.discovery[value]}
            </button>
          ))}
        </div>
      </div>
      <div className="recommend-list">
        {items.map((d) => {
          const copy = kk.discovery.destinations[d.id];
          return (
            <button
              key={d.id}
              className="recommend-item"
              onClick={() => onOpen(d)}
            >
              <img
                src={photoPath(d)}
                alt={copy.alt}
                loading="lazy"
                width={170}
                height={140}
              />
              <span>
                <small>{copy.country}</small>
                <strong>{copy.city}</strong>
                <span>{copy.tag}</span>
              </span>
              <ArrowUpRight size={20} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
