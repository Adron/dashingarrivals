"use client";

// Polls arrivals for every stop on the board in one request (/api/arrivals).
// Polling pauses while the tab is hidden and catches up as soon as it's shown.
// Results are tagged with the stop list they're for, so an old board's results
// never show under a new one.

import { useEffect, useState } from "react";
import type { BatchArrivals } from "@/lib/types";

const REFRESH_MS = 20_000;

interface Result {
  key: string;
  data?: BatchArrivals;
  error?: string;
}

export function useBoardArrivals(stopIds: string[]) {
  const key = stopIds.join(",");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!key) return;

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      timer = undefined;
      try {
        const res = await fetch(`/api/arrivals?stops=${encodeURIComponent(key)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: BatchArrivals = await res.json();
        if (active) setResult({ key, data });
      } catch (err) {
        if (active) setResult({ key, error: err instanceof Error ? err.message : String(err) });
      } finally {
        if (active && !document.hidden) timer = setTimeout(tick, REFRESH_MS);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(timer);
        timer = undefined;
      } else if (!timer) {
        void tick();
      }
    };

    void tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key]);

  const current = result && result.key === key ? result : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: !!key && !current,
  };
}
