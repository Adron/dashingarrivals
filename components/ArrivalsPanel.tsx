"use client";

// Slide-in panel showing live arrival countdowns for the selected stop,
// grouped by mode.
// Bottom sheet on mobile, right-side panel on larger screens.

import { useSyncExternalStore } from "react";
import ArrivalList from "@/components/ArrivalList";
import BoardPanel from "@/components/BoardPanel";
import FavoriteStar from "@/components/FavoriteStar";
import { useAccount, useIsFavoriteStop } from "@/lib/account";
import { useBoard, useSelectedStop } from "@/lib/store";
import { MAX_BOARD_STOPS } from "@/lib/board";
import { useStopArrivals } from "@/components/useStopArrivals";
import type { Alert } from "@/lib/types";

// Ticking clock so countdowns update between the 20s arrival polls.
let clockNow = Date.now();
function subscribeClock(callback: () => void) {
  const iv = setInterval(() => {
    clockNow = Date.now();
    callback();
  }, 10_000);
  return () => clearInterval(iv);
}
function getNow() {
  return clockNow;
}
function getServerNow() {
  return 0;
}

export default function ArrivalsPanel({ alerts }: { alerts: Alert[] }) {
  const { selectedStop, setSelectedStop } = useSelectedStop();
  const { ids, tab, setTab, addStop } = useBoard();
  const { data, loading, error } = useStopArrivals(tab === "stop" ? selectedStop?.id ?? null : null);
  const now = useSyncExternalStore(subscribeClock, getNow, getServerNow);
  const saved = useIsFavoriteStop(selectedStop?.id ?? null);

  if (!selectedStop && tab !== "board") return (
    <button
      onClick={() => setTab("board")}
      className="absolute bottom-4 right-4 z-20 rounded-lg bg-white px-4 py-2 text-sm shadow-lg dark:bg-zinc-900 dark:text-zinc-100"
    >
      Board ({ids.length})
    </button>
  );

  const arrivals = data?.arrivals ?? [];

  // Alerts affecting this stop directly, or any route arriving here.
  const routeIds = new Set(arrivals.map((a) => a.routeId).filter(Boolean) as string[]);
  const stopAlerts = alerts.filter(
    (a) => (selectedStop && a.stopIds.includes(selectedStop.id)) || a.routeIds.some((r) => routeIds.has(r)),
  );

  return (
    <aside
      className="absolute inset-x-0 bottom-0 z-20 max-h-[55%] overflow-y-auto rounded-t-2xl bg-white/95 shadow-2xl backdrop-blur sm:inset-y-0 sm:right-0 sm:left-auto sm:w-80 sm:max-h-none sm:rounded-none sm:rounded-l-2xl dark:bg-zinc-900/95 dark:text-zinc-100"
      aria-label={tab === "board" ? "Board arrivals" : "Stop arrivals"}
    >
      <nav className="flex gap-4 border-b border-zinc-200 px-4 py-2 text-sm dark:border-zinc-700" aria-label="Arrivals views">
        <button disabled={!selectedStop} onClick={() => setTab("stop")} aria-pressed={tab === "stop"}>Stop</button>
        <button onClick={() => setTab("board")} aria-pressed={tab === "board"}>Board ({ids.length})</button>
        <button className="ml-auto" aria-label="Close arrivals" onClick={() => {
          setSelectedStop(null);
          setTab("stop");
        }}>×</button>
      </nav>
      {tab === "board" ? <BoardPanel now={now} /> : selectedStop && <>
      <header className="sticky top-0 flex items-start justify-between gap-2 border-b border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">
            {data?.stopName ?? selectedStop.name}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Stop #{selectedStop.code}
            {selectedStop.direction ? ` · ${selectedStop.direction}` : ""}
          </p>
        </div>
        <FavoriteStar
          active={saved}
          label={`stop ${selectedStop.code || selectedStop.name}`}
          onToggle={() =>
            useAccount.getState().toggleStop({
              id: selectedStop.id,
              code: selectedStop.code,
              name: data?.stopName ?? selectedStop.name,
              lat: selectedStop.lat,
              lon: selectedStop.lon,
              direction: selectedStop.direction,
            })
          }
        />
        <button
          onClick={() => setSelectedStop(null)}
          className="shrink-0 rounded-full px-2 py-1 text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="Close"
        >
          ×
        </button>
      </header>

      <div className="px-2 py-2">
        <button
          onClick={() => addStop(selectedStop)}
          disabled={ids.includes(selectedStop.id) || ids.length >= MAX_BOARD_STOPS}
          className="mb-2 rounded-md border border-zinc-300 px-2 py-1 text-xs disabled:opacity-50 dark:border-zinc-700"
        >
          {ids.includes(selectedStop.id) ? "On board" : ids.length >= MAX_BOARD_STOPS ? "Board full (5 stops)" : "Add to board"}
        </button>
        {stopAlerts.length > 0 && (
          <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950/40">
            <p className="mb-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
              ⚠ {stopAlerts.length} alert{stopAlerts.length === 1 ? "" : "s"} affecting this stop
            </p>
            <ul className="space-y-1">
              {stopAlerts.slice(0, 3).map((a) => (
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
        {error && (
          <p className="px-2 py-3 text-sm text-amber-600 dark:text-amber-400">
            Couldn&apos;t load arrivals — retrying…
          </p>
        )}
        {!error && arrivals.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {loading && !data ? "Loading arrivals…" : "No upcoming arrivals."}
          </p>
        )}
        <ArrivalList arrivals={arrivals} now={now} />
      </div>
      </>}
    </aside>
  );
}
