import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { gameStyle } from "./style";
import type { LngLat } from "../lib/geo";
import { useLang } from "../i18n";

// MapLibre 6 looks for its worker next to its own file, which a bundler moves; point at the copied asset
maplibregl.setWorkerUrl(workerUrl);

interface MapProps {
  center: LngLat;
  zoom?: number;
  cooperative?: boolean;
  onClick?: (at: LngLat) => void;
  onMap?: (map: maplibregl.Map) => void;
  children?: (map: maplibregl.Map) => ReactNode;
  className?: string;
}

export function GameMap({ center, zoom = 15, cooperative, onClick, onMap, children, className }: MapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const onMapRef = useRef(onMap);
  onMapRef.current = onMap;
  const { lang } = useLang();
  const firstLang = useRef(lang);

  useEffect(() => {
    let m: maplibregl.Map | null = null;
    let cancelled = false;
    gameStyle(firstLang.current)
      .then((style) => {
        if (cancelled || !ref.current) return;
        m = new maplibregl.Map({
          container: ref.current,
          style,
          center: [center.lng, center.lat],
          zoom,
          maxPitch: 0,
          dragRotate: false,
          pitchWithRotate: false,
          cooperativeGestures: cooperative,
          attributionControl: false,
        });
        // top-right keeps the OpenStreetMap credit visible above the mission card
        m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
        // start folded to the (i) button so it never sits on top of the mission card
        m.once("load", () =>
          m?.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"),
        );
        m.touchZoomRotate.disableRotation();
        m.keyboard.disableRotation();
        m.on("click", (e: maplibregl.MapMouseEvent) => clickRef.current?.({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
        setMap(m);
        onMapRef.current?.(m);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      m?.remove();
    };
    // the map is created once; later center changes are handled with flyTo by the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // switching language swaps label text only; HTML markers stay put
  useEffect(() => {
    if (!map || lang === firstLang.current) return;
    firstLang.current = lang;
    gameStyle(lang)
      .then((style) => map.setStyle(style, { diff: true }))
      .catch(() => {});
  }, [lang, map]);

  return (
    <div className={`map-wrap ${className ?? ""}`}>
      <div ref={ref} className="map" />
      {failed && <div className="map-fail">{lang === "he" ? "המפה לא נטענה. כדאי לבדוק את החיבור ולרענן." : "The map didn't load. Check your connection and refresh."}</div>}
      {map && children?.(map)}
    </div>
  );
}

interface MarkerProps {
  map: maplibregl.Map;
  at: LngLat;
  anchor?: maplibregl.PositionAnchor;
  draggable?: boolean;
  onDragEnd?: (at: LngLat) => void;
  children: ReactNode;
}

/** A MapLibre marker whose content is ordinary React. */
export function MapMarker({ map, at, anchor = "bottom", draggable, onDragEnd, children }: MarkerProps) {
  const [el] = useState(() => document.createElement("div"));
  const marker = useRef<maplibregl.Marker | null>(null);
  const dragRef = useRef(onDragEnd);
  dragRef.current = onDragEnd;

  useEffect(() => {
    const m = new maplibregl.Marker({ element: el, anchor, draggable }).setLngLat([at.lng, at.lat]).addTo(map);
    m.on("dragend", () => {
      const p = m.getLngLat();
      dragRef.current?.({ lng: p.lng, lat: p.lat });
    });
    marker.current = m;
    return () => {
      m.remove();
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, el, anchor, draggable]);

  useEffect(() => {
    marker.current?.setLngLat([at.lng, at.lat]);
  }, [at.lng, at.lat]);

  return createPortal(children, el);
}
