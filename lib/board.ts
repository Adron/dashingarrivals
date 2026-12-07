import type { Arrival, Stop, StopArrivals } from "@/lib/types";

export const MAX_BOARD_STOPS = 5;
export const STOP_ID_PATTERN = /^\d+_[A-Za-z0-9.-]+$/;

export function parseBoardParam(value: string | null | undefined): string[] {
  const ids: string[] = [];
  for (const raw of (value ?? "").split(",")) {
    const id = raw.trim();
    if (!STOP_ID_PATTERN.test(id) || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length === MAX_BOARD_STOPS) break;
  }
  return ids;
}

export function formatBoardParam(ids: readonly string[]): string {
  return parseBoardParam(ids.join(",")).join(",");
}

export function boardLink(origin: string, ids: readonly string[]): string {
  const url = new URL("/", origin);
  const board = formatBoardParam(ids);
  if (board) url.searchParams.set("board", board);
  return url.toString();
}

export function mergeBoardArrivals(
  stops: Stop[],
  results: Record<string, StopArrivals>,
): { stop: Stop; arrival: Arrival }[] {
  return stops
    .flatMap((stop) => (results[stop.id]?.arrivals ?? []).map((arrival) => ({ stop, arrival })))
    .sort((a, b) => a.arrival.arrivalTime - b.arrival.arrivalTime);
}
