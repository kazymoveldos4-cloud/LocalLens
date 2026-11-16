import { Heart } from "lucide-react";
import { kk, format } from "../i18n";
import { photoPath, type Destination } from "../data/destinations";
export function DestinationCard({
  destination,
  onOpen,
  active = false,
}: {
  destination: Destination;
  onOpen: (d: Destination) => void;
  active?: boolean;
  landscape?: boolean;
}) {
  const copy = kk.discovery.destinations[destination.id];
  return (
    <article
      className={
        "destination-card travel-destination " + (active ? "is-selected" : "")
      }
    >
      <button
        className="destination-open"
        onClick={() => onOpen(destination)}
        aria-label={format(kk.discovery.open, { name: copy.city })}
      >
        <div className="destination-image">
          <img
            src={photoPath(destination)}
            alt={copy.alt}
            loading="lazy"
            width={1000}
            height={750}
          />
        </div>
        <div className="destination-copy">
          <h3>{copy.city}</h3>
          <span>{copy.country}</span>
        </div>
      </button>
      <span
        className="favorite-shell"
        tabIndex={0}
        role="note"
        aria-label={kk.travel.favorite}
        title={kk.travel.favorite}
      >
        <button
          disabled
          className="favorite-button"
          aria-label={kk.travel.favorite}
        >
          <Heart size={19} />
        </button>
        <span className="favorite-hint" aria-hidden="true">
          {kk.travel.development}
        </span>
      </span>
    </article>
  );
}
