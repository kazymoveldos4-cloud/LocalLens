import { useEffect, useRef, useState } from "react";
import {
  Map as GLMap,
  Marker,
  Popup,
  LngLatBounds,
  setWorkerUrl,
  setWorkerCount,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, Expand, LocateFixed, RefreshCw } from "lucide-react";
import coordinates from "../../../../shared/data/coordinates.json";
import { kk } from "../../../../shared/i18n";
import type { Destination } from "../../../../shared/data/destinations";
const copy = kk.mapFirst;
setWorkerUrl(workerUrl);
setWorkerCount(2);
export default function DiscoverMap({
  items,
  active,
  onSelect,
  onDetails,
  onFullscreen,
  selectionMode = "pointer",
}: {
  selectionMode?: "pointer" | "keyboard";
  items: Destination[];
  active: Destination | null;
  onSelect: (d: Destination, keyboard?: boolean) => void;
  onDetails: (d: Destination) => void;
  onFullscreen?: () => void;
}) {
  const container = useRef<HTMLDivElement>(null),
    map = useRef<GLMap | null>(null),
    markers = useRef(new globalThis.Map<string, Marker>());
  const callbacks = useRef({ onSelect });
  callbacks.current = { onSelect };
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "unsupported"
  >("loading");
  const [retry, setRetry] = useState(0);
  const keyboard = useRef(false);
  const popup = useRef<Popup | null>(null);
  const detailCallback = useRef(onDetails);
  detailCallback.current = onDetails;
  useEffect(() => {
    if (!container.current) return;
    let instance: GLMap;
    const initial = active ? coordinates[active.id] : coordinates.bali;
    try {
      instance = new GLMap({
        container: container.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [initial.lng, initial.lat],
        zoom: active?.id === "bali" ? 9 : 11.5,
        maxZoom: 18,
        minZoom: 2,
        pixelRatio: Math.min(devicePixelRatio, 1.5),
        attributionControl: false,
        renderWorldCopies: false,
        locale: {
          "Map.Title": copy.map,
          "Map.Description": copy.map,
          "AttributionControl.ToggleAttribution": copy.source,
        },
      });
    } catch {
      setStatus("unsupported");
      return;
    }
    map.current = instance;
    let alive = true;
    const timer = setTimeout(() => {
      if (alive && !instance.isStyleLoaded()) setStatus("error");
    }, 20000);
    instance.on("load", () => {
      if (alive) {
        clearTimeout(timer);
        for (const layer of instance.getStyle().layers) {
          if (
            layer.type === "fill" &&
            /water/i.test(layer.id) &&
            !/waterway|bridge/i.test(layer.id)
          )
            instance.setPaintProperty(layer.id, "fill-color", "#b5e1ed");
          if (layer.type === "fill" && /park|wood|forest/i.test(layer.id))
            instance.setPaintProperty(layer.id, "fill-color", "#d8ead1");
        }
        setStatus("ready");
      }
    });
    instance.on("error", () => {
      if (alive) setStatus("error");
    });
    instance.on("idle", () => {
      if (alive && instance.isStyleLoaded()) setStatus("ready");
    });
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(container.current);
    return () => {
      alive = false;
      clearTimeout(timer);
      resize.disconnect();
      for (const m of markers.current.values()) m.remove();
      markers.current.clear();
      popup.current?.remove();
      popup.current = null;
      instance.remove();
      map.current = null;
    };
  }, [retry]);
  useEffect(() => {
    if (!map.current) return;
    for (const m of markers.current.values()) m.remove();
    markers.current.clear();
    for (const d of items) {
      const el = document.createElement("button");
      el.className = "discover-pin";
      el.type = "button";
      const label = copy.mapSelect.replace(
        "{name}",
        kk.discovery.destinations[d.id].city,
      );
      el.setAttribute("aria-label", label);
      el.title = label;
      const span = document.createElement("span");
      span.className = "discover-pin-dot";
      el.append(span);
      el.addEventListener("click", (e) => {
        keyboard.current = e.detail === 0;
        callbacks.current.onSelect(d, e.detail === 0);
      });
      const point = coordinates[d.id];
      const marker = new Marker({ element: el, anchor: "center" })
        .setLngLat([point.lng, point.lat])
        .addTo(map.current);
      markers.current.set(d.id, marker);
    }
    return () => {
      for (const m of markers.current.values()) m.remove();
      markers.current.clear();
    };
  }, [items, retry]);
  useEffect(() => {
    for (const [id, m] of markers.current) {
      m.getElement().classList.toggle("selected", active?.id === id);
      m.getElement().setAttribute("aria-pressed", String(active?.id === id));
    }
    popup.current?.remove();
    popup.current = null;
    if (!active || !map.current) return;
    const p = coordinates[active.id];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const options = {
      center: [p.lng, p.lat] as [number, number],
      zoom: ["bali", "lofoten"].includes(active.id)
        ? 9
        : ["cappadocia"].includes(active.id)
          ? 10.5
          : 11.5,
    };
    map.current.stop();
    if (reduced || keyboard.current || selectionMode === "keyboard")
      map.current.jumpTo(options);
    else map.current.flyTo({ ...options, duration: 850, essential: false });
    keyboard.current = false;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "discover-popup-card";
    card.setAttribute(
      "aria-label",
      copy.detailsLabel.replace(
        "{name}",
        kk.discovery.destinations[active.id].city,
      ),
    );
    const image = document.createElement("img");
    image.src = "/images/discovery/" + active.id + ".jpg";
    image.alt = "";
    card.append(image);
    const text = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = kk.discovery.destinations[active.id].city;
    const country = document.createElement("small");
    country.textContent = kk.discovery.destinations[active.id].country;
    text.append(title, country);
    card.append(text);
    card.addEventListener("click", () => detailCallback.current(active));
    popup.current = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 23,
      anchor: "bottom",
      focusAfterOpen: false,
      maxWidth: "230px",
      className: "discover-place-popup",
    })
      .setLngLat([p.lng, p.lat])
      .setDOMContent(card)
      .addTo(map.current);
  }, [active?.id, items, retry, selectionMode]);
  return (
    <div className="discover-map-engine">
      <div
        className="discover-gl-map"
        ref={container}
        role="region"
        aria-label={copy.map}
      />
      <div className="discover-map-controls">
        <button
          aria-label={copy.zoomIn}
          title={copy.zoomIn}
          onClick={(event) =>
            map.current?.zoomIn({
              duration:
                event.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 180,
            })
          }
        >
          <Plus size={18} />
        </button>
        <button
          aria-label={copy.zoomOut}
          title={copy.zoomOut}
          onClick={(event) =>
            map.current?.zoomOut({
              duration:
                event.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 180,
            })
          }
        >
          <Minus size={18} />
        </button>
        <button
          aria-label={copy.overview}
          title={copy.overview}
          onClick={(event) => {
            if (!map.current || !items.length) return;
            const bounds = new LngLatBounds();
            items.forEach((d) => {
              const p = coordinates[d.id];
              bounds.extend([p.lng, p.lat]);
            });
            map.current.fitBounds(bounds, {
              padding: 65,
              maxZoom: 12,
              duration:
                event.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 450,
            });
          }}
        >
          <LocateFixed size={18} />
        </button>
        {onFullscreen && (
          <button
            aria-label={copy.fullscreen}
            title={copy.fullscreen}
            onClick={onFullscreen}
          >
            <Expand size={17} />
          </button>
        )}
      </div>
      {status === "loading" && (
        <span className="discover-map-status" role="status">
          {copy.loading}
        </span>
      )}
      {(status === "error" || status === "unsupported") && (
        <div className="discover-map-error" role="status">
          <p>{status === "unsupported" ? copy.noWebGL : copy.mapError}</p>
          <button
            onClick={() => {
              setStatus("loading");
              setRetry((v) => v + 1);
            }}
          >
            <RefreshCw size={14} />
            {copy.retry}
          </button>
        </div>
      )}
      <div className="discover-map-attribution">
        <a
          href="https://openfreemap.org"
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.copyrightOpenFreeMap}
        </a>
        <span aria-hidden="true"> · </span>
        <a
          href="https://openmaptiles.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.copyrightOpenMapTiles}
        </a>
        <span aria-hidden="true"> · </span>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.copyrightOSM}
        </a>
      </div>
    </div>
  );
}
