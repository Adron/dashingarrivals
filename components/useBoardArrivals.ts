"use client";

import { useEffect, useState } from "react";
import { useBoard } from "@/lib/store";
import type { Stop, StopArrivals } from "@/lib/types";

interface Result {
  key: string;
  arrivals: Record<string, StopArrivals>;
  errors: Record<string, string>;
}

export function useBoardArrivals() {
  const key = useBoard((s) => s.ids.join(","));
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;

    const read = async <T,>(path: string): Promise<T> => {
      const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    };

    const tick = async () => {
      if (document.hidden || running) return;
      running = true;
      const arrivals: Record<string, StopArrivals> = {};
      const errors: Record<string, string> = {};
      await Promise.all(ids.map(async (id) => {
        const path = `/api/stops/${encodeURIComponent(id)}`;
        await Promise.all([
          (async () => {
            if (useBoard.getState().stops[id]) return;
            try {
              const stop = await read<Stop>(path);
              if (!controller.signal.aborted && stop.id === id) useBoard.getState().hydrateStop(stop);
            } catch {
              errors[id] = "Could not load stop details — retrying…";
            }
          })(),
          (async () => {
            try {
              arrivals[id] = await read<StopArrivals>(`${path}/arrivals`);
            } catch {
              errors[id] = "Could not load this stop — retrying…";
            }
          })(),
        ]);
      }));
      running = false;
      if (!controller.signal.aborted) {
        setResult({ key, arrivals, errors });
        if (!document.hidden) timer = setTimeout(tick, 20_000);
      }
    };

    const onVisibility = () => {
      clearTimeout(timer);
      if (!document.hidden) void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key]);

  return {
    arrivals: result?.key === key ? result.arrivals : {},
    errors: result?.key === key ? result.errors : {},
    loading: !!key && result?.key !== key,
  };
}
