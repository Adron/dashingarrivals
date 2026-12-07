"use client";

// Upcoming arrivals grouped by mode (trains, buses, ferries), each row showing
// the countdown and whether it's a real-time prediction or the schedule.

import { formatArrival, formatDeviation } from "@/lib/time";
import type { Arrival, VehicleType } from "@/lib/types";

const MODE_ORDER: VehicleType[] = ["train", "bus", "ferry"];
const MODE_LABEL: Record<VehicleType, string> = { train: "Trains", bus: "Buses", ferry: "Ferries" };

/** Arrivals split by mode, in MODE_ORDER, keeping each group's time order. */
export function groupByMode(arrivals: Arrival[]): { mode: VehicleType; arrivals: Arrival[] }[] {
  return MODE_ORDER.map((mode) => ({
    mode,
    arrivals: arrivals.filter((a) => (a.mode ?? "bus") === mode),
  })).filter((g) => g.arrivals.length > 0);
}

export default function ArrivalList({ arrivals, now }: { arrivals: Arrival[]; now: number }) {
  return (
    <div className="space-y-2">
      {groupByMode(arrivals).map((group) => (
        <section key={group.mode} aria-label={MODE_LABEL[group.mode]}>
          <h3 className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {MODE_LABEL[group.mode]}
          </h3>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {group.arrivals.map((a, i) => (
              <ArrivalRow key={`${a.routeShortName}-${a.arrivalTime}-${i}`} arrival={a} now={now} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ArrivalRow({ arrival: a, now, stopLabel }: { arrival: Arrival; now: number; stopLabel?: string }) {
  const label = formatArrival(a.arrivalTime, now);
  const due = label === "Due";
  const detail = a.predicted
    ? `Live${a.deviationMs === undefined ? "" : ` · ${formatDeviation(a.deviationMs)}`}`
    : "Scheduled";

  return (
    <li className="flex items-center gap-3 px-2 py-2.5">
      <span className="inline-flex min-w-11 shrink-0 items-center justify-center rounded-md bg-zinc-900 px-2 py-1 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
        {a.routeShortName || "—"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{a.headsign}</span>
        {stopLabel && <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{stopLabel}</span>}
        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{detail}</span>
      </span>
      <span
        className={`shrink-0 text-sm font-semibold tabular-nums ${
          due ? "text-green-600 dark:text-green-400" : ""
        }`}
        title={a.predicted ? "Real-time" : "Scheduled"}
      >
        {label}
        {a.predicted ? (
          <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-green-500 align-middle" />
        ) : (
          <span className="ml-1 text-[10px] font-normal text-zinc-400">sched</span>
        )}
      </span>
    </li>
  );
}
