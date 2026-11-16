import { ArrowUpRight, Heart } from "lucide-react";
import { kk, format } from "../../../../shared/i18n";
import {
  photoPath,
  type Destination,
} from "../../../../shared/data/destinations";
export function DiscoverCard({
  destination,
  onSelect,
  onDetails,
  active = false,
  story = false,
  imageOnly = false,
}: {
  destination: Destination;
  onSelect: (d: Destination, keyboard: boolean) => void;
  onDetails: (d: Destination) => void;
  active?: boolean;
  story?: boolean;
  imageOnly?: boolean;
}) {
  const copy = kk.discovery.destinations[destination.id];
  return (
    <article
      className={
        "discover-card " +
        (story ? "is-story " : "") +
        (imageOnly ? "is-image " : "") +
        (active ? "is-selected" : "")
      }
    >
      <button
        className="discover-card-select"
        aria-label={format(kk.mapFirst.selectLabel, { name: copy.city })}
        aria-pressed={active}
        onClick={(event) => onSelect(destination, event.detail === 0)}
      >
        <img
          src={photoPath(destination)}
          alt={copy.alt}
          loading="lazy"
          width={600}
          height={800}
        />
        <span className="discover-card-caption">
          <small>{copy.country}</small>
          <strong>{copy.city}</strong>
        </span>
      </button>
      <button
        className="discover-card-details"
        aria-label={format(kk.mapFirst.detailsLabel, { name: copy.city })}
        title={kk.mapFirst.details}
        onClick={() => onDetails(destination)}
      >
        <ArrowUpRight size={16} />
      </button>
      {!story && (
        <span
          className="discover-favorite"
          tabIndex={0}
          role="note"
          aria-label={kk.mapFirst.favoriteUnavailable}
          title={kk.mapFirst.favoriteUnavailable}
        >
          <button disabled aria-label={kk.mapFirst.favoriteUnavailable}>
            <Heart size={15} />
          </button>
          <span>{kk.mapFirst.development}</span>
        </span>
      )}
    </article>
  );
}
