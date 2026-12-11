"use client";

// Every route's geometry for the map's all-routes layer. The file is built by
// scripts/build-route-shapes.mjs and downloaded once, the first time someone
// turns Routes on; its version makes the URL safe to cache as immutable.

import { create } from "zustand";
import meta from "@/data/route-shapes.meta.json";
import type { RouteSummary } from "@/lib/types";

export const ROUTE_SHAPES_URL = `/data/route-shapes.json?v=${meta.version}`;

export type RouteShapes = GeoJSON.FeatureCollection<GeoJSON.MultiLineString, RouteSummary>;

/** "KCM:100001" — the same key favorites use. */
export function routeShapeKey(r: Pick<RouteSummary, "agency" | "routeId">): string {
  return `${r.agency}:${r.routeId}`;
}

// Natural order, so "2" sorts before "10".
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Routes matching a search, best first: exact short name, then short names
 * starting with the query, then any match in the short or long name.
 */
export function searchRoutes(routes: RouteSummary[], query: string, limit = 8): RouteSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = (r: RouteSummary): number => {
    const short = r.shortName.toLowerCase();
    if (short === q) return 0;
    if (short.startsWith(q)) return 1;
    if (short.includes(q) || (r.longName ?? "").toLowerCase().includes(q)) return 2;
    return -1;
  };
  return routes
    .map((r) => ({ r, rank: rank(r) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || collator.compare(a.r.shortName, b.r.shortName))
    .slice(0, limit)
    .map((x) => x.r);
}

interface RouteShapesState {
  status: "idle" | "loading" | "ready" | "error";
  shapes: RouteShapes | null;
  routes: RouteSummary[];
  /** Download the shapes once; calling again after an error retries. */
  load: () => void;
}

export const useRouteShapes = create<RouteShapesState>((set, get) => ({
  status: "idle",
  shapes: null,
  routes: [],
  load: () => {
    if (get().status === "loading" || get().status === "ready") return;
    set({ status: "loading" });
    fetch(ROUTE_SHAPES_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<RouteShapes>;
      })
      .then((shapes) =>
        set({ status: "ready", shapes, routes: shapes.features.map((f) => f.properties) }),
      )
      .catch(() => set({ status: "error" }));
  },
}));
