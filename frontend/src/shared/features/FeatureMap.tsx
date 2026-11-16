import { useEffect, useRef, useState } from "react";
import {
  Map as GLMap,
  Marker,
  Popup,
  LngLatBounds,
  setWorkerUrl,
  setWorkerCount,
  type GeoJSONSource,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, LocateFixed, RefreshCw } from "lucide-react";
import { kk, format } from "../i18n";
import { validPoint, type MapPoint } from "./data";
setWorkerUrl(workerUrl);
setWorkerCount(2);
export default function FeatureMap({
  points,
  activeId,
  onSelect,
  onDetails,
  mode = "pointer",
  line = false,
  numbered = false,
}: {
  points: MapPoint[];
  activeId?: string;
  onSelect?: (p: MapPoint, keyboard: boolean) => void;
  onDetails?: (p: MapPoint) => void;
  mode?: "pointer" | "keyboard";
  line?: boolean;
  numbered?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<GLMap | null>(null),
    markers = useRef(new globalThis.Map<string, Marker>()),
    popup = useRef<Popup | null>(null);
  const keyboardSelection = useRef(false);
  const callbacks = useRef({ onSelect, onDetails, points, line });
  callbacks.current = { onSelect, onDetails, points, line };
  const [attempt, setAttempt] = useState(0),
    [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const safePoints = points.filter(validPoint);
  const active = safePoints.find((p) => p.id === activeId) ?? safePoints[0];
  const updateLine = () => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const current = callbacks.current;
    const data = {
      type: "FeatureCollection" as const,
      features:
        current.line && current.points.filter(validPoint).length > 1
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: {
                  type: "LineString" as const,
                  coordinates: current.points
                    .filter(validPoint)
                    .map((p) => [p.lng, p.lat]),
                },
              },
            ]
          : [],
    };
    if (!m.getSource("feature-route")) {
      m.addSource("feature-route", { type: "geojson", data });
      m.addLayer({
        id: "feature-route",
        source: "feature-route",
        type: "line",
        paint: {
          "line-color": getComputedStyle(document.documentElement)
            .getPropertyValue("--color-primary")
            .trim(),
          "line-width": 3,
          "line-dasharray": [2, 2],
        },
      });
    } else (m.getSource("feature-route") as GeoJSONSource).setData(data);
  };
  useEffect(() => {
    if (!host.current) return;
    let instance: GLMap;
    try {
      instance = new GLMap({
        container: host.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: active ? [active.lng, active.lat] : [20, 25],
        zoom: active ? (active.zoom ?? 11) : 2,
        pixelRatio: Math.min(devicePixelRatio, 1.5),
        minZoom: 2,
        maxZoom: 18,
        renderWorldCopies: false,
        attributionControl: false,
        locale: {
          "Map.Title": kk.featurePages.map,
          "Map.Description": kk.featurePages.map,
        },
      });
    } catch {
      setStatus("error");
      return;
    }
    map.current = instance;
    let alive = true;
    const timeout = setTimeout(() => {
      if (alive && !instance.isStyleLoaded()) setStatus("error");
    }, 20000);
    instance.on("load", () => {
      if (!alive) return;
      clearTimeout(timeout);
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
      updateLine();
    });
    instance.on("error", () => {
      if (alive) setStatus("error");
    });
    instance.on("idle", () => {
      if (alive && instance.isStyleLoaded()) setStatus("ready");
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(host.current);
    return () => {
      alive = false;
      clearTimeout(timeout);
      observer.disconnect();
      popup.current?.remove();
      popup.current = null;
      markers.current.forEach((m) => m.remove());
      markers.current.clear();
      instance.remove();
      map.current = null;
    };
  }, [attempt]);
  useEffect(() => {
    if (!map.current) return;
    markers.current.forEach((m) => m.remove());
    markers.current.clear();
    points.filter(validPoint).forEach((point, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "feature-marker";
      button.setAttribute(
        "aria-label",
        format(kk.featurePages.select, { name: point.label }),
      );
      const dot = document.createElement("span");
      dot.textContent = numbered ? String(index + 1) : "";
      button.append(dot);
      button.addEventListener("click", (event) => {
        keyboardSelection.current = event.detail === 0;
        callbacks.current.onSelect?.(point, event.detail === 0);
      });
      const marker = new Marker({ element: button })
        .setLngLat([point.lng, point.lat])
        .addTo(map.current!);
      markers.current.set(point.id, marker);
    });
    updateLine();
  }, [points, numbered, line, attempt]);
  useEffect(() => {
    for (const [id, marker] of markers.current) {
      marker.getElement().classList.toggle("active", id === active?.id);
      marker
        .getElement()
        .setAttribute("aria-pressed", String(id === active?.id));
    }
    popup.current?.remove();
    popup.current = null;
    if (!map.current || !active) return;
    const opts = {
      center: [active.lng, active.lat] as [number, number],
      zoom: active.zoom ?? 11,
    };
    map.current.stop();
    if (
      mode === "keyboard" ||
      keyboardSelection.current ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      map.current.jumpTo(opts);
    else map.current.flyTo({ ...opts, duration: 700 });
    keyboardSelection.current = false;
    const button = document.createElement("button");
    button.className = "feature-map-popup";
    button.type = "button";
    button.textContent = active.label;
    button.setAttribute(
      "aria-label",
      format(kk.featurePages.open, { name: active.label }),
    );
    button.addEventListener("click", () =>
      callbacks.current.onDetails?.(active),
    );
    if (onDetails)
      popup.current = new Popup({
        closeButton: false,
        closeOnClick: false,
        focusAfterOpen: false,
        offset: 20,
        maxWidth: "230px",
      })
        .setLngLat([active.lng, active.lat])
        .setDOMContent(button)
        .addTo(map.current);
  }, [active?.id, points, mode, attempt]);
  return (
    <div className="feature-map">
      <div
        ref={host}
        className="feature-map-canvas"
        role="region"
        aria-label={kk.featurePages.map}
      />
      <div className="feature-map-controls">
        <button
          aria-label={kk.featurePages.zoomIn}
          onClick={(e) =>
            map.current?.zoomIn({
              duration:
                e.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 160,
            })
          }
        >
          <Plus size={18} />
        </button>
        <button
          aria-label={kk.featurePages.zoomOut}
          onClick={(e) =>
            map.current?.zoomOut({
              duration:
                e.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 160,
            })
          }
        >
          <Minus size={18} />
        </button>
        <button
          aria-label={kk.featurePages.overview}
          onClick={(e) => {
            if (!safePoints.length || !map.current) return;
            const bounds = new LngLatBounds();
            safePoints.forEach((p) => bounds.extend([p.lng, p.lat]));
            map.current.fitBounds(bounds, {
              padding: 55,
              maxZoom: 12,
              duration:
                e.detail === 0 ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 450,
            });
          }}
        >
          <LocateFixed size={18} />
        </button>
      </div>
      {status !== "ready" && (
        <div className="feature-map-message" role="status">
          <span>
            {status === "loading"
              ? kk.featurePages.mapLoading
              : kk.featurePages.mapUnavailable}
          </span>
          {status === "error" && (
            <button
              onClick={() => {
                setStatus("loading");
                setAttempt((v) => v + 1);
              }}
            >
              <RefreshCw size={14} />
              {kk.featurePages.retry}
            </button>
          )}
        </div>
      )}
      {!points.length && (
        <span className="feature-map-empty">{kk.featurePages.emptyMap}</span>
      )}
      {line && points.length > 1 && (
        <span className="feature-map-line-note">
          {kk.featurePages.lineNotice}
        </span>
      )}
      <div className="feature-map-attribution">
        <a
          href="https://openfreemap.org"
          target="_blank"
          rel="noopener noreferrer"
        >
          {kk.mapFirst.copyrightOpenFreeMap}
        </a>
        <span aria-hidden="true"> · </span>
        <a
          href="https://openmaptiles.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {kk.mapFirst.copyrightOpenMapTiles}
        </a>
        <span aria-hidden="true"> · </span>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          {kk.mapFirst.copyrightOSM}
        </a>
      </div>
    </div>
  );
}
