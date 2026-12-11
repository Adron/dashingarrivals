"use client";

// Upcoming arrivals, each row showing the countdown and whether it's a
// real-time prediction or the schedule: grouped by mode (trains, buses,
// ferries) for one stop, or as one timeline labeled by stop for the board.

import { formatArrival, formatDeviation } from "@/lib/time";
import type { Arrival, TimelineArrival, VehicleType } from "@/lib/types";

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

/** Every arrival across the board's stops, in time order, each labeled with its stop. */
export function ArrivalTimeline({ arrivals, now }: { arrivals: TimelineArrival[]; now: number }) {
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {arrivals.map((a, i) => (
        <ArrivalRow
          key={`${a.stopId}-${a.routeShortName}-${a.arrivalTime}-${i}`}
          arrival={a}
          now={now}
          stop={a}
        />
      ))}
    </ul>
  );
}

function ArrivalRow({
  arrival: a,
  now,
  stop,
}: {
  arrival: Arrival;
  now: number;
  /** Set on the board's timeline: which stop this arrival is at. */
  stop?: Pick<TimelineArrival, "stopIndex" | "stopLabel">;
}) {
  const label = formatArrival(a.arrivalTime, now);
  const due = label === "Due";
  const status = a.predicted
    ? `Live${a.deviationMs === undefined ? "" : ` · ${formatDeviation(a.deviationMs)}`}`
    : "Scheduled";
  const detail = stop ? `${stop.stopLabel} · ${status}` : status;

  return (
    <li className="flex items-center gap-3 px-2 py-2.5">
      <span className="inline-flex min-w-11 shrink-0 items-center justify-center rounded-md bg-zinc-900 px-2 py-1 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
        {a.routeShortName || "—"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{a.headsign}</span>
        <span className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          {stop && (
            <span
              className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white"
              aria-label={`Stop ${stop.stopIndex}`}
            >
              {stop.stopIndex}
            </span>
          )}
          <span className="truncate">{detail}</span>
        </span>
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
