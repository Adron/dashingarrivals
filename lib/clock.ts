"use client";

// A shared ticking clock for arrival countdowns, so they update between polls.
// The snapshot is cached between ticks: useSyncExternalStore requires a stable
// value, and returning Date.now() on every read makes React re-render forever.

import { useSyncExternalStore } from "react";

const TICK_MS = 10_000;

let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(callback: () => void) {
  listeners.add(callback);
  if (!timer) {
    // The cached time may be stale if nothing was subscribed; refresh it now.
    now = Date.now();
    queueMicrotask(callback);
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

const getNow = () => now;

/** The current time in ms, updated every 10 seconds. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getNow, getNow);
}
