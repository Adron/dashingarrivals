// Per-stop arrivals cache, so many people watching the same stop (on boards,
// group pages, or the stop panel) cost one OneBusAway call per TTL. Same tiers
// as lib/cache.ts: per-instance memory, shared Redis when configured, and a
// per-instance single-flight per stop. Server-side only.

import { Redis } from "@upstash/redis";
import { config } from "@/lib/config";
import { fetchArrivals } from "@/lib/oba";
import type { StopArrivals } from "@/lib/types";

export const ARRIVALS_TTL_MS = 15_000;

const redis =
  config.kvUrl && config.kvToken ? new Redis({ url: config.kvUrl, token: config.kvToken }) : null;

const memory = new Map<string, { data: StopArrivals; expires: number }>();
const inflight = new Map<string, Promise<StopArrivals>>();

const redisKey = (stopId: string) => `arrivals:${stopId}`;

export async function getStopArrivals(stopId: string): Promise<StopArrivals> {
  const now = Date.now();
  const hit = memory.get(stopId);
  if (hit && hit.expires > now) return hit.data;

  if (redis) {
    try {
      const cached = await redis.get<StopArrivals>(redisKey(stopId));
      if (cached) {
        memory.set(stopId, { data: cached, expires: now + ARRIVALS_TTL_MS });
        return cached;
      }
    } catch {
      // Redis trouble shouldn't stop arrivals; fall through to OneBusAway.
    }
  }

  let pending = inflight.get(stopId);
  if (!pending) {
    pending = refresh(stopId).finally(() => inflight.delete(stopId));
    inflight.set(stopId, pending);
  }
  return pending;
}

async function refresh(stopId: string): Promise<StopArrivals> {
  const data = await fetchArrivals(stopId);
  memory.set(stopId, { data, expires: Date.now() + ARRIVALS_TTL_MS });
  // Keep the per-instance map from growing without bound.
  if (memory.size > 2000) {
    const now = Date.now();
    for (const [id, v] of memory) if (v.expires <= now) memory.delete(id);
  }
  if (redis) {
    try {
      await redis.set(redisKey(stopId), data, { px: ARRIVALS_TTL_MS });
    } catch {
      // Best effort.
    }
  }
  return data;
}
