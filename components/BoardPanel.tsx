"use client";

import { useState } from "react";
import { ArrivalRow } from "@/components/ArrivalList";
import { useBoardArrivals } from "@/components/useBoardArrivals";
import SaveBoardGroup from "@/components/SaveBoardGroup";
import { boardLink, mergeBoardArrivals } from "@/lib/board";
import { useBoard, useMapFocus, useSelectedStop } from "@/lib/store";

export default function BoardPanel({ now }: { now: number }) {
  const { ids, stops, removeStop, setIds } = useBoard();
  const { arrivals, errors, loading } = useBoardArrivals();
  const [copyMessage, setCopyMessage] = useState("");
  const rows = mergeBoardArrivals(ids.flatMap((id) => stops[id] ? [stops[id]] : []), arrivals);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(boardLink(window.location.origin, ids));
      setCopyMessage("Link copied.");
    } catch {
      setCopyMessage("Could not copy. Copy the URL from your address bar.");
    }
  };

  return (
    <div className="space-y-3 px-3 py-3">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Up to 5 stops, one timeline. This board lives in the URL, not browser storage.
      </p>
      <ul className="space-y-2">
        {ids.map((id) => (
          <li key={id} className="flex items-start justify-between gap-2 text-sm">
            <div className="min-w-0">
              <button
                className="block max-w-full truncate text-left hover:underline"
                disabled={!stops[id]}
                onClick={() => {
                  useSelectedStop.getState().setSelectedStop(stops[id]);
                  useMapFocus.getState().focusOn({ ...stops[id], zoom: 16 });
                }}
              >
                {stops[id]?.name ?? id}
              </button>
              {stops[id] && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Stop #{stops[id].code}{stops[id].direction ? ` · ${stops[id].direction}` : ""}
                </p>
              )}
              {errors[id] && <p role="status" className="text-xs text-amber-600">{errors[id]}</p>}
            </div>
            <button aria-label={`Remove stop ${stops[id]?.name ?? id}`} onClick={() => removeStop(id)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-3 text-xs font-medium">
          <button onClick={copy} className="hover:underline">Copy link</button>
          {ids.every((id) => !!stops[id]) && <SaveBoardGroup stops={ids.map((id) => stops[id])} />}
          <button onClick={() => setIds([])} className="hover:underline">Clear board</button>
        </div>
      )}
      {copyMessage && <p role="status" className="text-xs">{copyMessage}</p>}
      {rows.length === 0 && (
        <p className="py-3 text-center text-sm text-zinc-500 dark:text-zinc-400">
          {!ids.length ? "Select a stop on the map, then Add to board."
            : loading ? "Loading board…" : "No upcoming arrivals."}
        </p>
      )}
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800" aria-label="Board timeline">
        {rows.map(({ stop, arrival }, i) => (
          <ArrivalRow
            key={`${stop.id}-${arrival.routeId}-${arrival.arrivalTime}-${i}`}
            arrival={arrival}
            now={now}
            stopLabel={`${stop.name} · #${stop.code}${stop.direction ? ` · ${stop.direction}` : ""}`}
          />
        ))}
      </ul>
    </div>
  );
}
