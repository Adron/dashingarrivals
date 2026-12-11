"use client";

// The Board tab: up to 5 stops, and one timeline of every arrival across them,
// soonest first, each row labeled with its stop's number and name.

import { useState } from "react";
import { ArrivalTimeline } from "@/components/ArrivalList";
import { useBoardArrivals } from "@/components/useBoardArrivals";
import { MAX_BOARD_STOPS, type BoardStop } from "@/lib/board";
import { isStopArrivals, mergeArrivals } from "@/lib/mergeArrivals";
import { useBoard, useMapFocus, useSelectedStop } from "@/lib/store";
import type { Alert } from "@/lib/types";

const TIMELINE_LIMIT = 60;

function openStop(stop: BoardStop) {
  useSelectedStop.getState().setSelectedStop({ ...stop, routeIds: [] });
  useMapFocus.getState().focusOn({ lat: stop.lat, lon: stop.lon, zoom: 16 });
}

export default function StopBoard({ alerts, now }: { alerts: Alert[]; now: number }) {
  const { stops, remove, clear } = useBoard();
  const { data, error, loading } = useBoardArrivals(stops.map((s) => s.id));
  const [copied, setCopied] = useState(false);

  if (stops.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
        Your board is empty. Open a stop and tap <b>＋ Board</b> to add it. Up to{" "}
        {MAX_BOARD_STOPS} stops show here together.
      </p>
    );
  }

  const timeline = data ? mergeArrivals(data, stops) : [];
  const failing = data ? stops.filter((s) => !isStopArrivals(data[s.id])) : [];

  // Alerts for any board stop, or any route arriving at one.
  const stopIds = new Set(stops.map((s) => s.id));
  const routeIds = new Set(timeline.map((a) => a.routeId).filter(Boolean) as string[]);
  const boardAlerts = alerts.filter(
    (a) => a.stopIds.some((s) => stopIds.has(s)) || a.routeIds.some((r) => routeIds.has(r)),
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked; the link is still in the address bar.
    }
  };

  return (
    <div className="px-2 py-2">
      <ol className="mb-2 space-y-1">
        {stops.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <StopNumber n={i + 1} />
            <button
              onClick={() => openStop(s)}
              className="min-w-0 flex-1 text-left"
              title="Show this stop's arrivals"
              data-analytics="board:open-stop"
            >
              <span className="block truncate text-sm">{s.name}</span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                Stop #{s.code}
                {s.direction ? ` · ${s.direction}` : ""}
              </span>
            </button>
            <button
              onClick={() => remove(s.id)}
              className="shrink-0 rounded-full px-1.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
              aria-label={`Remove ${s.name} from the board`}
              data-analytics="board:remove"
            >
              ×
            </button>
          </li>
        ))}
      </ol>

      <div className="mb-2 flex items-center justify-between gap-2 px-2 text-xs">
        <span className="text-zinc-500 dark:text-zinc-400">
          {stops.length}/{MAX_BOARD_STOPS} stops
        </span>
        <span className="flex gap-3">
          <button onClick={copyLink} className="font-medium text-blue-600 hover:underline dark:text-blue-400" data-analytics="board:copy-link">
            {copied ? "Copied ✓" : "Copy link"}
          </button>
          <button onClick={clear} className="text-zinc-500 hover:underline dark:text-zinc-400" data-analytics="board:clear">
            Clear
          </button>
        </span>
      </div>

      {boardAlerts.length > 0 && (
        <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950/40">
          <p className="mb-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
            ⚠ {boardAlerts.length} alert{boardAlerts.length === 1 ? "" : "s"} affecting these stops
          </p>
          <ul className="space-y-1">
            {boardAlerts.slice(0, 3).map((a) => (
              <li key={a.id} className="text-xs leading-snug text-amber-900 dark:text-amber-200">
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {a.header}
                  </a>
                ) : (
                  a.header
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(error || failing.length > 0) && (
        <p className="px-2 py-1 text-xs text-amber-600 dark:text-amber-400">
          {error
            ? "Couldn't load arrivals — retrying…"
            : `Couldn't load stop ${failing.map((s) => stops.indexOf(s) + 1).join(", ")} — retrying…`}
        </p>
      )}
      {!error && timeline.length === 0 && (
        <p className="px-2 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
          {loading ? "Loading arrivals…" : "No upcoming arrivals."}
        </p>
      )}
      <ArrivalTimeline arrivals={timeline.slice(0, TIMELINE_LIMIT)} now={now} />
    </div>
  );
}

/** The stop's number on the board, matching its pin on the map. */
export function StopNumber({ n }: { n: number }) {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
      {n}
    </span>
  );
}
