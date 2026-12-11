import { describe, expect, it, vi } from "vitest";
import type maplibregl from "maplibre-gl";
import { applyAllRoutes, routesAt, type AllRoutesState } from "@/components/map/allRoutes";
import { routeShapeKey, searchRoutes } from "@/lib/routeShapes";
import type { RouteSummary } from "@/lib/types";

const route = (shortName: string, longName?: string, agency = "KCM"): RouteSummary => ({
  agency,
  routeId: `id-${shortName}`,
  shortName,
  longName,
  mode: "bus",
  color: "#123456",
});

const ROUTES = [
  route("10", "Capitol Hill - Downtown Seattle"),
  route("1", "Kinnear - Downtown Seattle"),
  route("545", "Redmond - Seattle", "ST"),
  route("E Line", "Aurora Village - Downtown Seattle"),
  route("101", "Renton Transit Center - Downtown Seattle"),
];

describe("searchRoutes", () => {
  it("puts an exact short name first, then prefixes in natural order", () => {
    expect(searchRoutes(ROUTES, "1").map((r) => r.shortName)).toEqual(["1", "10", "101"]);
  });

  it("matches long names, ignoring case and spaces around the query", () => {
    expect(searchRoutes(ROUTES, "  redmond ").map((r) => r.shortName)).toEqual(["545"]);
    expect(searchRoutes(ROUTES, "e line").map((r) => r.shortName)).toEqual(["E Line"]);
  });

  it("returns nothing for an empty query and respects the limit", () => {
    expect(searchRoutes(ROUTES, " ")).toEqual([]);
    expect(searchRoutes(ROUTES, "seattle", 2)).toHaveLength(2);
  });

  it("keys routes the same way favorites do", () => {
    expect(routeShapeKey({ agency: "KCM", routeId: "100001" })).toBe("KCM:100001");
  });
});

function fakeMap(features: { properties: RouteSummary }[] = []) {
  return {
    getLayer: vi.fn(() => ({})),
    setLayoutProperty: vi.fn(),
    setFilter: vi.fn(),
    setPaintProperty: vi.fn(),
    queryRenderedFeatures: vi.fn(() => features),
  };
}

const STATE: AllRoutesState = {
  visible: true,
  typeVisible: { bus: true, train: false, ferry: true },
  agencyVisible: { KCM: true, ST: false },
  selectedKey: null,
  hoverKey: null,
};

describe("applyAllRoutes", () => {
  it("hides every layer and stops there when Routes is off", () => {
    const map = fakeMap();
    applyAllRoutes(map as unknown as maplibregl.Map, { ...STATE, visible: false });
    expect(map.setLayoutProperty).toHaveBeenCalledTimes(3);
    expect(map.setLayoutProperty).toHaveBeenCalledWith("all-routes-line", "visibility", "none");
    expect(map.setFilter).not.toHaveBeenCalled();
  });

  it("filters to the visible modes and agencies", () => {
    const map = fakeMap();
    applyAllRoutes(map as unknown as maplibregl.Map, STATE);
    expect(map.setFilter).toHaveBeenCalledWith("all-routes-line", [
      "all",
      ["in", ["get", "mode"], ["literal", ["bus", "ferry"]]],
      ["in", ["get", "agency"], ["literal", ["KCM"]]],
    ]);
    expect(map.setPaintProperty).toHaveBeenCalledWith("all-routes-line", "line-opacity", 0.75);
  });

  it("dims the other routes while one is selected", () => {
    const map = fakeMap();
    applyAllRoutes(map as unknown as maplibregl.Map, { ...STATE, selectedKey: "KCM:1" });
    expect(map.setPaintProperty).toHaveBeenCalledWith("all-routes-line", "line-opacity", 0.25);
  });
});

describe("routesAt", () => {
  it("returns each route under the point once, in natural order", () => {
    const r10 = route("10");
    const r2 = route("2");
    const map = fakeMap([{ properties: r10 }, { properties: r2 }, { properties: r10 }]);
    const point = { x: 50, y: 50 } as maplibregl.Point;
    expect(routesAt(map as unknown as maplibregl.Map, point).map((r) => r.shortName)).toEqual([
      "2",
      "10",
    ]);
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith(
      [
        [46, 46],
        [54, 54],
      ],
      { layers: ["all-routes-hit"] },
    );
  });
});
