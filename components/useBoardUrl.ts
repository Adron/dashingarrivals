"use client";

// Keeps the board in the page URL (?board=1_1040,1_578): on load it rebuilds
// the board from the link (looking up each stop's details), and afterwards it
// rewrites the link whenever the board changes. Nothing goes to browser
// storage. replaceState, so building a board doesn't fill the back button.

import { useEffect, useRef } from "react";
import { formatBoardParam, parseBoardParam, type BoardStop } from "@/lib/board";
import { useBoard, usePanel } from "@/lib/store";
import type { Stop } from "@/lib/types";

async function fetchBoardStop(id: string): Promise<BoardStop | null> {
  try {
    const res = await fetch(`/api/stops/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const s = (await res.json()) as Stop;
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      lat: s.lat,
      lon: s.lon,
      ...(s.direction ? { direction: s.direction } : {}),
    };
  } catch {
    return null;
  }
}

export function useBoardUrl(): void {
  const stops = useBoard((s) => s.stops);
  const hydrated = useRef(false);

  useEffect(() => {
    const ids = parseBoardParam(new URLSearchParams(window.location.search).get("board"));
    if (ids.length === 0) {
      hydrated.current = true;
      return;
    }
    let cancelled = false;
    Promise.all(ids.map(fetchBoardStop)).then((found) => {
      if (cancelled) return;
      const stops = found.filter((s): s is BoardStop => !!s);
      useBoard.getState().load(stops);
      if (stops.length > 0) usePanel.getState().show("board");
      hydrated.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    const url = new URL(window.location.href);
    const value = formatBoardParam(stops.map((s) => s.id));
    if (value) url.searchParams.set("board", value);
    else url.searchParams.delete("board");
    // Keep the commas readable in the address bar.
    const next = url.toString().replace(/%2C/g, ",");
    if (next !== window.location.href) window.history.replaceState(window.history.state, "", next);
  }, [stops]);
}
