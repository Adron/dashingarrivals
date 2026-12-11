// The all-routes layer: every route as a thin line in its color, filtered by
// the vehicle-type and agency toggles, with a hover highlight and a wide
// invisible hit line so thin routes are easy to click. MapView installs it on
// every style load and calls applyAllRoutes whenever its state changes.

import type maplibregl from "maplibre-gl";
import type { RouteSummary, VehicleType } from "@/lib/types";

const SOURCE = "all-routes";
const LINE_LAYER = "all-routes-line";
const HOVER_LAYER = "all-routes-hover";
const HIT_LAYER = "all-routes-hit";
const LAYERS = [LINE_LAYER, HOVER_LAYER, HIT_LAYER];

export const ALL_ROUTES_HIT_LAYER = HIT_LAYER;

const KEY: maplibregl.ExpressionSpecification = [
  "concat",
  ["get", "agency"],
  ":",
  ["get", "routeId"],
];

export interface AllRoutesState {
  visible: boolean;
  typeVisible: Record<VehicleType, boolean>;
  agencyVisible: Record<string, boolean>;
  /** Key of the route shown by the route overlay; the rest dim while it's set. */
  selectedKey: string | null;
  /** Key of the route under the pointer. */
  hoverKey: string | null;
}

/** Add the source and layers (below `beforeId`) if a style swap removed them. */
export function installAllRoutes(
  map: maplibregl.Map,
  data: GeoJSON.FeatureCollection,
  beforeId?: string,
): void {
  if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: "geojson", data });
  const layout: maplibregl.LineLayerSpecification["layout"] = {
    "line-join": "round",
    "line-cap": "round",
    visibility: "none",
  };
  if (!map.getLayer(LINE_LAYER)) {
    map.addLayer(
      {
        id: LINE_LAYER,
        type: "line",
        source: SOURCE,
        layout,
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": 0.75,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1, 12, 1.6, 16, 3],
        },
      },
      beforeId,
    );
  }
  if (!map.getLayer(HOVER_LAYER)) {
    map.addLayer(
      {
        id: HOVER_LAYER,
        type: "line",
        source: SOURCE,
        layout,
        filter: ["==", KEY, ""],
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 12, 4, 16, 6],
        },
      },
      beforeId,
    );
  }
  if (!map.getLayer(HIT_LAYER)) {
    map.addLayer(
      {
        id: HIT_LAYER,
        type: "line",
        source: SOURCE,
        layout,
        paint: { "line-color": "#000000", "line-opacity": 0, "line-width": 12 },
      },
      beforeId,
    );
  }
}

export function setAllRoutesData(map: maplibregl.Map, data: GeoJSON.FeatureCollection): void {
  (map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(data);
}

/** Show or hide the layer and apply the filters, dimming and hover highlight. */
export function applyAllRoutes(map: maplibregl.Map, s: AllRoutesState): void {
  if (!map.getLayer(LINE_LAYER)) return;
  for (const id of LAYERS) map.setLayoutProperty(id, "visibility", s.visible ? "visible" : "none");
  if (!s.visible) return;

  const modes = Object.keys(s.typeVisible).filter((t) => s.typeVisible[t as VehicleType]);
  const agencies = Object.keys(s.agencyVisible).filter((a) => s.agencyVisible[a]);
  const shown: maplibregl.FilterSpecification = [
    "all",
    ["in", ["get", "mode"], ["literal", modes]],
    ["in", ["get", "agency"], ["literal", agencies]],
  ];
  map.setFilter(LINE_LAYER, shown);
  map.setFilter(HIT_LAYER, shown);
  map.setFilter(HOVER_LAYER, ["all", shown, ["==", KEY, s.hoverKey ?? ""]]);
  map.setPaintProperty(LINE_LAYER, "line-opacity", s.selectedKey ? 0.25 : 0.75);
}

/** Distinct routes under a point (with a few pixels of slack), in natural order. */
export function routesAt(map: maplibregl.Map, point: maplibregl.Point): RouteSummary[] {
  const pad = 4;
  const features = map.queryRenderedFeatures(
    [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ],
    { layers: [HIT_LAYER] },
  );
  const byKey = new Map<string, RouteSummary>();
  for (const f of features) {
    const p = f.properties as RouteSummary;
    byKey.set(`${p.agency}:${p.routeId}`, p);
  }
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  return [...byKey.values()].sort((a, b) => collator.compare(a.shortName, b.shortName));
}
