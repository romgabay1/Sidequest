import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { gameStyle } from "./style";
import type { LngLat } from "../lib/geo";
import { useLang } from "../i18n";
import { STRINGS } from "../i18n/strings";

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
          locale: STRINGS[firstLang.current].mapUi,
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
    relabel(map, STRINGS[lang].mapUi);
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

/** The map library writes its labels once; rewrite them in place when the language changes. */
function relabel(map: maplibregl.Map, ui: Record<string, string>) {
  const root = map.getContainer();
  const set = (sel: string, attrs: string[], text: string) =>
    root.querySelectorAll(sel).forEach((el) => attrs.forEach((a) => (a === "text" ? (el.textContent = text) : el.setAttribute(a, text))));
  set(".maplibregl-canvas", ["aria-label"], ui["Map.Title"]);
  set(".maplibregl-ctrl-attrib-button", ["title", "aria-label"], ui["AttributionControl.ToggleAttribution"]);
  set(".maplibregl-desktop-message", ["text"], ui[/Mac/.test(navigator.platform) ? "CooperativeGesturesHandler.MacHelpText" : "CooperativeGesturesHandler.WindowsHelpText"]);
  set(".maplibregl-mobile-message", ["text"], ui["CooperativeGesturesHandler.MobileHelpText"]);
  // keep the map's own locale in step for anything it creates later
  (map as unknown as { _locale?: Record<string, string> })._locale = { ...(map as unknown as { _locale?: Record<string, string> })._locale, ...ui };
}

interface MarkerProps {
  map: maplibregl.Map;
  at: LngLat;
  label?: string;
  anchor?: maplibregl.PositionAnchor;
  draggable?: boolean;
  onDragEnd?: (at: LngLat) => void;
  children: ReactNode;
}

/** A MapLibre marker whose content is ordinary React. */
export function MapMarker({ map, at, anchor = "bottom", draggable, onDragEnd, label, children }: MarkerProps) {
  const { t } = useLang();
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

  // the library labels every marker "Map marker"; say what this one is, in the app's language
  useEffect(() => {
    el.setAttribute("aria-label", label || t.mapUi["Marker.Title"]);
  }, [el, label, t]);

  return createPortal(children, el);
}
