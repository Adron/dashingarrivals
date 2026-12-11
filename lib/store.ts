// Client-side UI state: which vehicle types / agencies are visible on the map.

import { create } from "zustand";
import { ENABLED_AGENCIES } from "@/lib/agencies";
import { MAX_BOARD_STOPS, type BoardStop } from "@/lib/board";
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
  /** The all-routes layer; off until someone turns it on. */
  routesVisible: boolean;
  setType: (type: VehicleType, visible: boolean) => void;
  setAgency: (code: string, visible: boolean) => void;
  setRoutesVisible: (visible: boolean) => void;
}

export const useFilters = create<FiltersState>((set) => ({
  typeVisible: { bus: true, train: true, ferry: true },
  agencyVisible: Object.fromEntries(FILTERABLE_AGENCIES.map((a) => [a.code, true])),
  routesVisible: false,
  setType: (type, visible) =>
    set((s) => ({ typeVisible: { ...s.typeVisible, [type]: visible } })),
  setAgency: (code, visible) =>
    set((s) => ({ agencyVisible: { ...s.agencyVisible, [code]: visible } })),
  setRoutesVisible: (visible) => set({ routesVisible: visible }),
}));

/** The right-side panel (bottom sheet on mobile): a stop's arrivals, or the board. */
export type PanelTab = "stop" | "board";

interface PanelState {
  open: boolean;
  tab: PanelTab;
  show: (tab: PanelTab) => void;
  close: () => void;
}

export const usePanel = create<PanelState>((set) => ({
  open: false,
  tab: "stop",
  show: (tab) => set({ open: true, tab }),
  close: () => set({ open: false }),
}));

interface SelectedStopState {
  selectedStop: Stop | null;
  setSelectedStop: (stop: Stop | null) => void;
}

export const useSelectedStop = create<SelectedStopState>((set) => ({
  selectedStop: null,
  // Selecting a stop opens its arrivals in the panel.
  setSelectedStop: (stop) => {
    set({ selectedStop: stop });
    if (stop) usePanel.getState().show("stop");
  },
}));

export type BoardAddResult = "added" | "duplicate" | "full";

/** The board: up to MAX_BOARD_STOPS stops, kept in the URL by useBoardUrl. */
interface BoardState {
  stops: BoardStop[];
  add: (stop: BoardStop) => BoardAddResult;
  remove: (stopId: string) => void;
  load: (stops: BoardStop[]) => void;
  clear: () => void;
}

export const useBoard = create<BoardState>((set, get) => ({
  stops: [],
  add: (stop) => {
    const { stops } = get();
    if (stops.some((s) => s.id === stop.id)) return "duplicate";
    if (stops.length >= MAX_BOARD_STOPS) return "full";
    set({ stops: [...stops, stop] });
    return "added";
  },
  remove: (stopId) => set((s) => ({ stops: s.stops.filter((x) => x.id !== stopId) })),
  load: (stops) => set({ stops: stops.slice(0, MAX_BOARD_STOPS) }),
  clear: () => set({ stops: [] }),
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
