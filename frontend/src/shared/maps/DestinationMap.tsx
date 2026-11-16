import { useEffect, useRef, useState, useId } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import {
  Plus,
  Minus,
  Expand,
  Shrink,
  LocateFixed,
  ArrowUpRight,
  RefreshCw,
  X,
} from "lucide-react";
import { kk, format } from "../i18n";
import { photoPath, type Destination } from "../data/destinations";
import coordinates from "../data/coordinates.json";
import "leaflet/dist/leaflet.css";
type Props = {
  items: Destination[];
  active: Destination | null;
  onSelect: (d: Destination) => void;
  onDetails: (d: Destination) => void;
};
type Style = "terrain" | "street";
const position = (d: Destination): L.LatLngTuple => [
  coordinates[d.id].lat,
  coordinates[d.id].lng,
];
function MapSurface({
  items,
  active,
  onSelect,
  onDetails,
  expanded,
  onExpand,
}: { expanded: boolean; onExpand: () => void } & Props) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    tile = useRef<L.TileLayer | null>(null),
    group = useRef<L.LayerGroup | null>(null),
    pins = useRef(new Map<string, L.Marker>());
  const callbacks = useRef({ onSelect });
  callbacks.current = { onSelect };
  const [style, setStyle] = useState<Style>("terrain");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  useEffect(() => {
    if (!host.current) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const initial = active ?? items[0];
    const instance = L.map(host.current, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 2,
      maxZoom: 17,
      scrollWheelZoom: false,
      zoomAnimation: !reduce,
      fadeAnimation: !reduce,
      worldCopyJump: true,
    }).setView(initial ? position(initial) : [35, 20], initial ? 11 : 2);
    map.current = instance;
    const attribution = L.control
      .attribution({ prefix: false })
      .addTo(instance);
    const osm =
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>';
    attribution.addAttribution(
      style === "terrain"
        ? osm +
            ' · SRTM · <a href="https://opentopomap.org/about" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA</a>)'
        : osm,
    );
    const layer = L.tileLayer(
      style === "terrain"
        ? "https://a.tile.opentopomap.org/{z}/{x}/{y}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: style === "terrain" ? 17 : 19,
        referrerPolicy: "strict-origin-when-cross-origin",
      },
    ).addTo(instance);
    tile.current = layer;
    setStatus("loading");
    let alive = true;
    layer.on("tileload", () => {
      if (alive) setStatus("ready");
    });
    layer.on("tileerror", () => {
      if (alive) setStatus("error");
    });
    group.current = L.layerGroup().addTo(instance);
    const resize = new ResizeObserver(() =>
      instance.invalidateSize({ pan: true, animate: false }),
    );
    resize.observe(host.current);
    const online = () => {
      setStatus("loading");
      layer.redraw();
    };
    window.addEventListener("online", online);
    return () => {
      alive = false;
      resize.disconnect();
      window.removeEventListener("online", online);
      instance.remove();
      map.current = null;
      tile.current = null;
      group.current = null;
      pins.current.clear();
    };
  }, [style]);
  useEffect(() => {
    if (!group.current) return;
    group.current.clearLayers();
    pins.current.clear();
    for (const d of items) {
      const copy = kk.discovery.destinations[d.id];
      const name = format(kk.dashboard.mapSelect, { name: copy.city });
      const element = document.createElement("span");
      element.className = "photo-pin-image";
      const img = document.createElement("img");
      img.src = photoPath(d);
      img.alt = "";
      element.append(img);
      const icon = L.divIcon({
        className: "travel-photo-pin",
        html: element,
        iconSize: [44, 49],
        iconAnchor: [22, 49],
      });
      const marker = L.marker(position(d), {
        icon,
        title: name,
        alt: name,
        keyboard: true,
      }).addTo(group.current);
      pins.current.set(d.id, marker);
      const el = marker.getElement();
      el?.setAttribute("aria-label", name);
      el?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          L.DomEvent.stop(e);
          callbacks.current.onSelect(d);
        }
      });
      marker.on("click", () => callbacks.current.onSelect(d));
      const tip = document.createElement("span");
      tip.textContent = copy.city;
      marker.bindTooltip(tip, { direction: "top", offset: [0, -42] });
    }
  }, [items, style]);
  useEffect(() => {
    for (const [id, marker] of pins.current) {
      marker.getElement()?.classList.toggle("selected", id === active?.id);
      marker
        .getElement()
        ?.setAttribute("aria-pressed", String(id === active?.id));
    }
    if (active && map.current) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced)
        map.current.setView(position(active), 11, { animate: false });
      else map.current.flyTo(position(active), 11, { duration: 0.7 });
    }
  }, [active?.id, items, style]);
  const overview = () => {
    if (map.current && items.length)
      map.current.fitBounds(L.latLngBounds(items.map(position)), {
        padding: [50, 50],
        maxZoom: 11,
        animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
  };
  const copy = active ? kk.discovery.destinations[active.id] : null;
  return (
    <div className={"travel-map-layout " + (expanded ? "expanded" : "")}>
      <div className="travel-map-frame">
        <div
          ref={host}
          className="travel-leaflet"
          role="region"
          aria-label={kk.dashboard.mapLabel}
        />
        <div className="travel-map-zoom">
          <button
            aria-label={kk.dashboard.zoomIn}
            onClick={() => map.current?.zoomIn()}
          >
            <Plus size={18} />
          </button>
          <button
            aria-label={kk.dashboard.zoomOut}
            onClick={() => map.current?.zoomOut()}
          >
            <Minus size={18} />
          </button>
        </div>
        <div className="travel-map-tools">
          <button
            aria-label={kk.travel.overview}
            title={kk.travel.overview}
            onClick={overview}
          >
            <LocateFixed size={18} />
          </button>
          <button
            aria-label={expanded ? kk.travel.mapClose : kk.travel.mapFull}
            title={expanded ? kk.travel.mapClose : kk.travel.mapFull}
            onClick={onExpand}
          >
            {expanded ? <Shrink size={18} /> : <Expand size={18} />}
          </button>
        </div>
        <select
          className="map-style-select"
          aria-label={kk.travel.mapStyle}
          value={style}
          onChange={(e) => setStyle(e.target.value as Style)}
        >
          <option value="terrain">{kk.travel.terrain}</option>
          <option value="street">{kk.travel.street}</option>
        </select>
        {status === "error" && (
          <div className="map-message" role="status">
            <p>{kk.dashboard.mapError}</p>
            <button
              onClick={() => {
                setStatus("loading");
                tile.current?.redraw();
              }}
            >
              <RefreshCw size={14} />
              {kk.dashboard.retryMap}
            </button>
          </div>
        )}
        {status === "loading" && (
          <span className="map-loading" role="status">
            {kk.dashboard.mapLoading}
          </span>
        )}
        {!items.length && (
          <span className="map-empty">{kk.dashboard.mapEmpty}</span>
        )}
      </div>
      <aside
        className="travel-map-selection"
        aria-label={kk.dashboard.selected}
      >
        {active && copy ? (
          <>
            <img
              src={photoPath(active)}
              alt={copy.alt}
              width={500}
              height={350}
            />
            <div className="travel-map-place">
              <span>{copy.country}</span>
              <h3>{copy.city}</h3>
              <button
                className="button primary"
                onClick={() => onDetails(active)}
              >
                {kk.travel.more}
                <ArrowUpRight size={16} />
              </button>
              <details className="coordinate-source">
                <summary>{kk.travel.locationSource}</summary>
                <p>{kk.travel.locationNote}</p>
                <a
                  href={coordinates[active.id].source}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {kk.common.openSource}
                  <ArrowUpRight size={12} />
                </a>
              </details>
            </div>
          </>
        ) : (
          <p>{kk.dashboard.empty}</p>
        )}
      </aside>
    </div>
  );
}
function FullMap({ onClose, ...props }: { onClose: () => void } & Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const overflowBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.showModal();
    return () => {
      document.body.style.overflow = overflowBefore;
      ref.current?.close();
      before?.focus();
    };
  }, []);
  return (
    <dialog
      className="full-map-dialog"
      ref={ref}
      aria-labelledby={label}
      onCancel={onClose}
    >
      <header>
        <h2 id={label}>{kk.travel.mapTitle}</h2>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label={kk.travel.mapClose}
        >
          <X size={22} />
        </button>
      </header>
      <MapSurface {...props} expanded onExpand={onClose} />
    </dialog>
  );
}
export function DestinationMap(props: Props & { explore?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const heading = useId();
  return (
    <section
      className={
        "destination-map-section " + (props.explore ? "is-explore" : "")
      }
      aria-labelledby={heading}
    >
      <div className="travel-section-heading">
        <h2 id={heading}>{kk.travel.mapTitle}</h2>
        {!props.explore && (
          <Link to="/explore">
            {kk.travel.exploreAll}
            <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      <MapSurface
        {...props}
        expanded={false}
        onExpand={() => setExpanded(true)}
      />
      {expanded && <FullMap {...props} onClose={() => setExpanded(false)} />}
    </section>
  );
}
