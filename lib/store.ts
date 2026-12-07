// Client-side UI state: which vehicle types / agencies are visible on the map.

import { create } from "zustand";
import { ENABLED_AGENCIES } from "@/lib/agencies";
import { parseBoardParam } from "@/lib/board";
import type { Stop, VehicleType } from "@/lib/types";

// Agencies that can appear on the map (enabled feeds + mock ferries).
export const FILTERABLE_AGENCIES: { code: string; name: string }[] = [
  ...ENABLED_AGENCIES.map((a) => ({ code: a.code, name: a.name })),
  { code: "WSF", name: "Washington State Ferries" },
];

export const VEHICLE_TYPES: VehicleType[] = ["bus", "train", "ferry"];

interface FiltersState {
  typeVisible: Record<VehicleType, boolean>;
  agencyVisible: Record<string, boolean>;
  setType: (type: VehicleType, visible: boolean) => void;
  setAgency: (code: string, visible: boolean) => void;
}

export const useFilters = create<FiltersState>((set) => ({
  typeVisible: { bus: true, train: true, ferry: true },
  agencyVisible: Object.fromEntries(FILTERABLE_AGENCIES.map((a) => [a.code, true])),
  setType: (type, visible) =>
    set((s) => ({ typeVisible: { ...s.typeVisible, [type]: visible } })),
  setAgency: (code, visible) =>
    set((s) => ({ agencyVisible: { ...s.agencyVisible, [code]: visible } })),
}));

interface SelectedStopState {
  selectedStop: Stop | null;
  setSelectedStop: (stop: Stop | null) => void;
}

export const useSelectedStop = create<SelectedStopState>((set) => ({
  selectedStop: null,
  setSelectedStop: (stop) => {
    set({ selectedStop: stop });
    if (stop) useBoard.getState().setTab("stop");
  },
}));

interface BoardState {
  ids: string[];
  stops: Record<string, Stop>;
  tab: "stop" | "board";
  setTab: (tab: "stop" | "board") => void;
  setIds: (ids: string[]) => void;
  addStop: (stop: Stop) => void;
  hydrateStop: (stop: Stop) => void;
  removeStop: (id: string) => void;
}

// The board is transient UI state. Only its ids are kept, in the URL.
export const useBoard = create<BoardState>((set) => ({
  ids: [],
  stops: {},
  tab: "stop",
  setTab: (tab) => set({ tab }),
  setIds: (raw) => set((state) => {
    const ids = parseBoardParam(raw.join(","));
    if (ids.join(",") === state.ids.join(",")) return state;
    return {
      ids,
      stops: Object.fromEntries(ids.flatMap((id) => state.stops[id] ? [[id, state.stops[id]]] : [])),
    };
  }),
  addStop: (stop) => set((state) => {
    const ids = parseBoardParam([...state.ids, stop.id].join(","));
    if (!ids.includes(stop.id)) return state;
    return { ids, stops: { ...state.stops, [stop.id]: stop }, tab: "board" };
  }),
  hydrateStop: (stop) => set((state) =>
    state.ids.includes(stop.id) ? { stops: { ...state.stops, [stop.id]: stop } } : state,
  ),
  removeStop: (id) => set((state) => ({
    ids: state.ids.filter((s) => s !== id),
    stops: Object.fromEntries(Object.entries(state.stops).filter(([key]) => key !== id)),
  })),
}));

/** A route selected from a vehicle popup, whose shape overlays the map. */
export interface SelectedRoute {
  /** Agency code (e.g. "KCM"). */
  agency: string;
  /** GTFS-RT route id, unprefixed (e.g. "100001"). */
  routeId: string;
  /** Display label (route short name). */
  shortName: string;
  /** Overlay color (agency color). */
  color: string;
}

interface SelectedRouteState {
  selectedRoute: SelectedRoute | null;
  /** True when the route's shape couldn't be loaded (e.g. upstream 429/404). */
  routeError: boolean;
  setSelectedRoute: (route: SelectedRoute | null) => void;
  setRouteError: (error: boolean) => void;
}

export const useSelectedRoute = create<SelectedRouteState>((set) => ({
  selectedRoute: null,
  routeError: false,
  // Selecting (or clearing) a route resets any prior error.
  setSelectedRoute: (route) => set({ selectedRoute: route, routeError: false }),
  setRouteError: (error) => set({ routeError: error }),
}));

/** A one-shot request to move the map (e.g. to a saved stop picked from a menu). */
export interface MapFocus {
  lat: number;
  lon: number;
  zoom: number;
}

interface MapFocusState {
  focus: MapFocus | null;
  focusOn: (focus: MapFocus) => void;
}

export const useMapFocus = create<MapFocusState>((set) => ({
  focus: null,
  // A fresh object each call, so asking for the same place twice still moves the map.
  focusOn: (focus) => set({ focus: { ...focus } }),
}));
