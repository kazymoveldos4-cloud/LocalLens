import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { kk } from "../../../../shared/i18n";
import type { Destination } from "../../../../shared/data/destinations";
import { DiscoverCard } from "./DiscoverCard";
import { EventsPreview } from "../../../events/EventsPreview";
export function RecommendationsPanel({
  items,
  active,
  onSelect,
  onDetails,
}: {
  items: Destination[];
  active: Destination | null;
  onSelect: (d: Destination, keyboard: boolean) => void;
  onDetails: (d: Destination) => void;
}) {
  const [tab, setTab] = useState<"places" | "images" | "events">("places");
  const stories = useRef<HTMLDivElement>(null);
  const [canPrevious, setCanPrevious] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const bounds = useRef({ previous: false, next: false });
  const storyItems = useMemo(() => {
    const order = ["bali", "kyoto", "lofoten", "venice", "seoul", "cappadocia"];
    return [...items]
      .sort(
        (a, b) =>
          (order.indexOf(a.id) < 0 ? 99 : order.indexOf(a.id)) -
          (order.indexOf(b.id) < 0 ? 99 : order.indexOf(b.id)),
      )
      .slice(0, 6);
  }, [items]);
  useEffect(() => {
    const el = stories.current;
    if (!el) {
      bounds.current = { previous: false, next: false };
      setCanPrevious(false);
      setCanNext(false);
      return;
    }
    el.scrollTo({ left: 0, behavior: "instant" });
    const update = () => {
      const previous = el.scrollLeft > 2;
      const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      if (bounds.current.previous !== previous) {
        bounds.current.previous = previous;
        setCanPrevious(previous);
      }
      if (bounds.current.next !== next) {
        bounds.current.next = next;
        setCanNext(next);
      }
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [storyItems]);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const scroll = (direction: number, keyboard: boolean) =>
    stories.current?.scrollBy({
      left: direction * stories.current.clientWidth * 0.8,
      behavior:
        keyboard || matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
  return (
    <aside
      className="discover-recommendations"
      aria-label={kk.mapFirst.panelLabel}
    >
      <div className="discover-panel-heading">
        <h2>{kk.mapFirst.inspiration}</h2>
        <div>
          <button
            aria-label={kk.mapFirst.previous}
            disabled={!canPrevious}
            onClick={(e) => scroll(-1, e.detail === 0)}
          >
            <ArrowLeft size={15} />
          </button>
          <button
            aria-label={kk.mapFirst.next}
            disabled={!canNext}
            onClick={(e) => scroll(1, e.detail === 0)}
          >
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
      {items.length ? (
        <div ref={stories} className="discover-stories">
          {storyItems.map((d) => (
            <DiscoverCard
              key={d.id}
              destination={d}
              active={active?.id === d.id}
              onSelect={onSelect}
              onDetails={onDetails}
              story
            />
          ))}
        </div>
      ) : (
        <p role="status" className="discover-empty">
          {kk.mapFirst.noResults}
        </p>
      )}
      <div className="discover-panel-heading lower">
        <h2>{kk.mapFirst.recommendations}</h2>
      </div>
      <div
        className="discover-tabs"
        role="tablist"
        aria-label={kk.mapFirst.recommendations}
      >
        {(["places", "images", "events"] as const).map((value, index) => (
          <button
            key={value}
            ref={(el) => {
              tabs.current[index] = el;
            }}
            id={"discover-tab-" + value}
            role="tab"
            aria-selected={tab === value}
            aria-controls="discover-recommendation-content"
            tabIndex={tab === value ? 0 : -1}
            onClick={() => setTab(value)}
            onKeyDown={(e) => {
              if (["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? 2
                      : (index + (e.key === "ArrowRight" ? 1 : 2)) % 3;
                setTab((["places", "images", "events"] as const)[next]);
                tabs.current[next]?.focus();
              }
            }}
          >
            {kk.mapFirst[value]}
          </button>
        ))}
      </div>
      <div
        id="discover-recommendation-content"
        role="tabpanel"
        aria-labelledby={"discover-tab-" + tab}
        tabIndex={0}
        className={
          "discover-content " + (tab === "images" ? "images-mode" : "")
        }
      >
        {tab === "events" ? (
          <EventsPreview />
        ) : items.length ? (
          <div className="discover-masonry">
            {items.map((d) => (
              <DiscoverCard
                key={d.id}
                destination={d}
                active={active?.id === d.id}
                onSelect={onSelect}
                onDetails={onDetails}
                imageOnly={tab === "images"}
              />
            ))}
          </div>
        ) : (
          <p role="status" className="discover-empty">
            {kk.mapFirst.noResults}
          </p>
        )}
      </div>
    </aside>
  );
}
