// One timeline for the board: every arrival across its stops, soonest first,
// each tagged with the stop it's for.

import type { BoardStop } from "@/lib/board";
import type { BatchArrivals, StopArrivals, TimelineArrival } from "@/lib/types";

export function isStopArrivals(v: BatchArrivals[string] | undefined): v is StopArrivals {
  return !!v && "arrivals" in v;
}

/** "Pine St & 3rd Ave (#578)" */
export function stopLabel(stop: Pick<BoardStop, "name" | "code">): string {
  return stop.code ? `${stop.name} (#${stop.code})` : stop.name;
}

export function mergeArrivals(batch: BatchArrivals, stops: BoardStop[]): TimelineArrival[] {
  const out: TimelineArrival[] = [];
  stops.forEach((stop, i) => {
    const result = batch[stop.id];
    if (!isStopArrivals(result)) return;
    for (const a of result.arrivals) {
      out.push({ ...a, stopId: stop.id, stopIndex: i + 1, stopLabel: stopLabel(stop) });
    }
  });
  return out.sort((a, b) => a.arrivalTime - b.arrivalTime || a.stopIndex - b.stopIndex);
}
