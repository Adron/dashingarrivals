// Core domain types shared across server and client.

export type VehicleType = "bus" | "train" | "ferry";

/** A single transit vehicle, normalized across all agency feeds. */
export interface Vehicle {
  /** Agency-prefixed unique id, e.g. "KCM_1234", to avoid cross-feed collisions. */
  id: string;
  /** Agency code, e.g. "KCM". */
  agency: string;
  agencyName: string;
  type: VehicleType;
  routeId?: string;
  /** Human-facing route label (falls back to routeId until the GTFS lookup lands). */
  routeShortName?: string;
  /** Rider-facing fleet/vehicle number (GTFS-RT vehicle label or id; vessel name for ferries). */
  vehicleNumber?: string;
  tripId?: string;
  lat: number;
  lon: number;
  /** Heading in degrees (0 = north), if the agency reports it. */
  bearing?: number;
  /** Ground speed in m/s, if reported. */
  speed?: number;
  /** Epoch milliseconds of the last position report. */
  timestamp: number;
}

/** Per-agency fetch result, surfaced so the UI can show source health. */
export interface SourceStatus {
  agency: string;
  ok: boolean;
  count: number;
  error?: string;
}

/** The merged snapshot served to clients. */
export interface VehicleSnapshot {
  vehicles: Vehicle[];
  /** Epoch milliseconds the snapshot was built. */
  updatedAt: number;
  sources: SourceStatus[];
}

/** One route in the all-routes layer (a feature's properties in route-shapes.json). */
export interface RouteSummary {
  /** Agency code, e.g. "KCM". */
  agency: string;
  /** GTFS-RT route id, unprefixed (as SelectedRoute uses), e.g. "100001". */
  routeId: string;
  shortName: string;
  longName?: string;
  mode: VehicleType;
  /** Route color, else the agency color, e.g. "#FDB71A". */
  color: string;
}

/** A transit stop (from OneBusAway stops-for-location). */
export interface Stop {
  /** OBA stop id, e.g. "1_1040". */
  id: string;
  /** Public stop number, e.g. "1040". */
  code: string;
  name: string;
  lat: number;
  lon: number;
  direction?: string;
  routeIds: string[];
}

/** One upcoming arrival at a stop. */
export interface Arrival {
  /** OBA route id (agency-prefixed, e.g. "1_100264") — for alert matching. */
  routeId?: string;
  routeShortName: string;
  headsign: string;
  /** True when arrivalTime is a real-time prediction (vs. scheduled). */
  predicted: boolean;
  /** Epoch ms of the arrival (predicted when available, else scheduled). */
  arrivalTime: number;
  scheduledTime: number;
  status?: string;
  /** Bus / train / ferry, from the route's GTFS type. */
  mode: VehicleType;
  /** Our agency code (e.g. "KCM"), when the route's agency is one we know. */
  agency?: string;
  /** Predicted minus scheduled, in ms; only set for real-time arrivals. */
  deviationMs?: number;
}

/** A GTFS-realtime service alert, normalized. */
export interface AlertPeriod {
  start?: number; // ms
  end?: number; // ms
}

export interface Alert {
  id: string;
  agency: string;
  header: string;
  description?: string;
  url?: string;
  /** Human-readable effect (e.g. "Detour"), when the feed provides one. */
  effect?: string;
  severity?: number;
  /** Agency-prefixed route ids this alert affects (e.g. "1_100264"). */
  routeIds: string[];
  /** Agency-prefixed stop ids this alert affects (e.g. "1_10190"). */
  stopIds: string[];
  activePeriods: AlertPeriod[];
}

/** Real-time arrivals for a single stop. */
export interface StopArrivals {
  stopName?: string;
  stopCode?: string;
  arrivals: Arrival[];
}

/** GET /api/arrivals response, keyed by stop id; a stop that failed has { error }. */
export type BatchArrivals = Record<string, StopArrivals | { error: string }>;

/** A row in the board's merged timeline: an arrival plus the stop it's for. */
export interface TimelineArrival extends Arrival {
  stopId: string;
  /** 1–5: the stop's position on the board, matching its numbered map pin. */
  stopIndex: number;
  /** "Pine St & 3rd Ave (#578)" */
  stopLabel: string;
}
