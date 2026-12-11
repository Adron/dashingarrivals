"use client";

// Slide-in panel with two tabs: Stop (live arrival countdowns for the selected
// stop, grouped by mode) and Board (one timeline across up to 5 stops).
// Bottom sheet on mobile, right-side panel on larger screens.

import { useState } from "react";
import ArrivalList from "@/components/ArrivalList";
import FavoriteStar from "@/components/FavoriteStar";
import StopBoard from "@/components/StopBoard";
import { useAccount, useIsFavoriteStop } from "@/lib/account";
import { useNow } from "@/lib/clock";
import { MAX_BOARD_STOPS, type BoardStop } from "@/lib/board";
import { useBoard, usePanel, useSelectedStop, type PanelTab } from "@/lib/store";
import { useStopArrivals } from "@/components/useStopArrivals";
import type { Alert, Stop } from "@/lib/types";

export default function ArrivalsPanel({ alerts }: { alerts: Alert[] }) {
  const { open, tab, show, close } = usePanel();
  const selectedStop = useSelectedStop((s) => s.selectedStop);
  const boardCount = useBoard((s) => s.stops.length);
  const now = useNow();

  // The Stop tab needs a selected stop; without one, only the board can show.
  const showing: PanelTab | null =
    !open ? null : tab === "board" ? "board" : selectedStop ? "stop" : null;
  if (!showing) return null;

  const closePanel = () => {
    close();
    useSelectedStop.getState().setSelectedStop(null);
  };

  return (
    <aside
      className="absolute inset-x-0 bottom-0 z-20 max-h-[55%] overflow-y-auto rounded-t-2xl bg-white/95 shadow-2xl backdrop-blur sm:inset-y-0 sm:right-0 sm:left-auto sm:w-80 sm:max-h-none sm:rounded-none sm:rounded-l-2xl dark:bg-zinc-900/95 dark:text-zinc-100"
      aria-label={showing === "stop" ? "Stop arrivals" : "Board"}
    >
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-zinc-200 bg-white/95 px-2 pt-2 backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
        <div role="tablist" className="flex flex-1 gap-1">
          <Tab active={showing === "stop"} disabled={!selectedStop} onClick={() => show("stop")}>
            Stop
          </Tab>
          <Tab active={showing === "board"} onClick={() => show("board")}>
            Board{" "}
            <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
              {boardCount}/{MAX_BOARD_STOPS}
            </span>
          </Tab>
        </div>
        <button
          onClick={closePanel}
          className="mb-1 shrink-0 rounded-full px-2 py-1 text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="Close"
        >
          ×
        </button>
      </div>

      {showing === "stop" && selectedStop ? (
        <StopTab key={selectedStop.id} stop={selectedStop} alerts={alerts} now={now} />
      ) : (
        <StopBoard alerts={alerts} now={now} />
      )}
    </aside>
  );
}

function Tab({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${
        active
          ? "border-blue-600 text-zinc-900 dark:text-zinc-100"
          : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}

/** One stop's arrivals, with ☆ save and ＋ Board. */
function StopTab({ stop, alerts, now }: { stop: Stop; alerts: Alert[]; now: number }) {
  const { data, loading, error } = useStopArrivals(stop.id);
  const saved = useIsFavoriteStop(stop.id);
  const onBoard = useBoard((s) => s.stops.some((b) => b.id === stop.id));
  const [boardFull, setBoardFull] = useState(false);

  const arrivals = data?.arrivals ?? [];
  const details: BoardStop = {
    id: stop.id,
    code: stop.code,
    name: data?.stopName ?? stop.name,
    lat: stop.lat,
    lon: stop.lon,
    ...(stop.direction ? { direction: stop.direction } : {}),
  };

  const toggleBoard = () => {
    const board = useBoard.getState();
    if (onBoard) {
      board.remove(stop.id);
      setBoardFull(false);
    } else {
      setBoardFull(board.add(details) === "full");
    }
  };

  // Alerts affecting this stop directly, or any route arriving here.
  const routeIds = new Set(arrivals.map((a) => a.routeId).filter(Boolean) as string[]);
  const stopAlerts = alerts.filter(
    (a) => a.stopIds.includes(stop.id) || a.routeIds.some((r) => routeIds.has(r)),
  );

  return (
    <>
      <header className="flex items-start justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{details.name}</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Stop #{stop.code}
            {stop.direction ? ` · ${stop.direction}` : ""}
          </p>
        </div>
        <button
          onClick={toggleBoard}
          className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
            onBoard
              ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-500"
              : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          }`}
          aria-pressed={onBoard}
          title={onBoard ? "Remove from the board" : "Add to the board"}
          data-analytics={onBoard ? "board:remove" : "board:add"}
        >
          {onBoard ? "✓ On board" : "＋ Board"}
        </button>
        <FavoriteStar
          active={saved}
          label={`stop ${stop.code || stop.name}`}
          onToggle={() => useAccount.getState().toggleStop(details)}
        />
      </header>

      <div className="px-2 py-2">
        {boardFull && (
          <p className="mb-2 rounded-lg bg-zinc-100 px-2 py-1.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            The board holds {MAX_BOARD_STOPS} stops. Remove one from the{" "}
            <button onClick={() => usePanel.getState().show("board")} className="font-semibold underline">
              Board
            </button>{" "}
            first.
          </p>
        )}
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
    </>
  );
}
