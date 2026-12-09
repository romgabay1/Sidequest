import type { StyleSpecification, LayerSpecification } from "maplibre-gl";

/**
 * Free vector tiles from OpenFreeMap (no key, no limits), recoloured to look like
 * an open-world game map: lavender land, blue-violet blocks, white streets,
 * cream highways, flat green parks and saturated water.
 */
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

export const C = {
  land: "#c7cae3",
  block: "#8d97cf",
  street: "#f6f6fb",
  major: "#f1e8c8",
  park: "#97c585",
  water: "#559cd0",
  sand: "#e8c87a",
  rail: "#a7abc9",
  airport: "#babdd8",
  label: "#ffffff",
  halo: "#22243a",
};

const nameExpr = (lang: string) => {
  const local = lang === "he" ? "name:he" : lang === "ar" ? "name:ar" : "name:en";
  return ["coalesce", ["get", local], ["get", "name:latin"], ["get", "name"]];
};

const GREEN_CLASSES = ["park", "grass", "wood", "forest", "cemetery", "pitch", "golf_course", "garden", "playground", "recreation_ground", "farmland", "meadow", "scrub", "nature_reserve"];

function restyleLayer(layer: LayerSpecification, lang: string): LayerSpecification | null {
  const l = layer as LayerSpecification & { "source-layer"?: string; paint?: Record<string, unknown>; layout?: Record<string, unknown> };
  const sl = l["source-layer"];
  const paint: Record<string, unknown> = { ...(l.paint ?? {}) };
  const layout: Record<string, unknown> = { ...(l.layout ?? {}) };
  const id = l.id.toLowerCase();

  switch (l.type) {
    case "background":
      return { ...l, paint: { "background-color": C.land } } as LayerSpecification;

    case "fill": {
      delete paint["fill-pattern"];
      let color: unknown = null;
      if (sl === "water") color = C.water;
      else if (sl === "building") color = C.block;
      else if (sl === "park") color = C.park;
      else if (sl === "aeroway") color = C.airport;
      else if (sl === "landcover")
        color = ["match", ["get", "class"], "sand", C.sand, "ice", "#e9ecf6", "rock", C.airport, C.park];
      else if (sl === "landuse")
        color = ["match", ["get", "class"], GREEN_CLASSES, C.park, ["beach"], C.sand, "rgba(0,0,0,0)"];
      if (color === null) return null;
      Object.assign(paint, { "fill-color": color, "fill-outline-color": color, "fill-opacity": 1, "fill-antialias": true });
      if (sl === "landcover" || sl === "landuse") paint["fill-opacity"] = 0.95;
      return { ...l, paint, layout } as LayerSpecification;
    }

    case "fill-extrusion": {
      // keep the map flat and top-down like a game minimap
      return {
        ...l,
        paint: { "fill-extrusion-color": C.block, "fill-extrusion-height": 0, "fill-extrusion-base": 0, "fill-extrusion-opacity": 1 },
      } as LayerSpecification;
    }

    case "line": {
      delete paint["line-pattern"];
      if (sl === "transportation") {
        if (id.includes("casing") || id.includes("outline")) return null;
        const isRail = id.includes("rail") || id.includes("transit") || id.includes("ferry");
        if (isRail) {
          paint["line-color"] = C.rail;
          return { ...l, paint, layout } as LayerSpecification;
        }
        delete paint["line-dasharray"];
        paint["line-color"] = ["match", ["get", "class"], ["motorway", "trunk", "primary"], C.major, C.street];
        paint["line-opacity"] = 1;
        return { ...l, paint, layout } as LayerSpecification;
      }
      if (sl === "waterway") {
        paint["line-color"] = C.water;
        return { ...l, paint, layout } as LayerSpecification;
      }
      if (sl === "boundary") {
        paint["line-color"] = "#9aa0c6";
        return { ...l, paint, layout } as LayerSpecification;
      }
      if (sl === "aeroway") {
        paint["line-color"] = "#d9dbeb";
        return { ...l, paint, layout } as LayerSpecification;
      }
      return null;
    }

    case "symbol": {
      if (sl === "poi" || sl === "housenumber" || sl === "aerodrome_label" || sl === "mountain_peak") return null;
      if (layout["icon-image"] && sl !== "place") return null; // road shields etc.
      if (sl === "transportation_name") {
        Object.assign(paint, { "text-color": "#5d6290", "text-halo-color": "#eef0fa", "text-halo-width": 1.2 });
        layout["text-field"] = nameExpr(lang);
        return { ...l, paint, layout } as LayerSpecification;
      }
      if (sl === "place" || sl === "water_name") {
        delete layout["icon-image"];
        Object.assign(paint, { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 2.2, "text-halo-blur": 0 });
        layout["text-field"] = nameExpr(lang);
        layout["text-font"] = ["Noto Sans Bold"];
        return { ...l, paint, layout } as LayerSpecification;
      }
      return null;
    }

    default:
      return null; // hillshade, raster, circles, heatmaps
  }
}

let base: Promise<StyleSpecification> | null = null;

/** The recoloured style, with place and street names in the app's language. */
export function gameStyle(lang: string): Promise<StyleSpecification> {
  base ??= fetch(STYLE_URL)
    .then((r) => r.json() as Promise<StyleSpecification>)
    .catch((err) => {
      base = null;
      throw err;
    });
  return base.then((style) => ({
    ...style,
    layers: style.layers.map((l) => restyleLayer(l, lang)).filter((x): x is LayerSpecification => x !== null),
  }));
}
