import { sanitizeStops, type FavoriteStop } from "@/lib/accountSettings";

export const MAX_GROUP_STOPS = 5;
export const MAX_GROUP_NAME = 40;

export interface StopGroup {
  id: string;
  name: string;
  stops: FavoriteStop[];
  createdAt: number;
  updatedAt: number;
}

export function validGroupId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

/** Clean groups without imposing a group-count limit. */
export function sanitizeGroups(value: unknown): StopGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: StopGroup[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const g = raw as Record<string, unknown>;
    if (!validGroupId(g.id) || seen.has(g.id) || typeof g.name !== "string") continue;
    const name = g.name.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME);
    const stops = sanitizeStops(g.stops).slice(0, MAX_GROUP_STOPS);
    if (!name || !stops.length) continue;
    if (typeof g.createdAt !== "number" || !Number.isFinite(g.createdAt) || g.createdAt < 0) continue;
    if (typeof g.updatedAt !== "number" || !Number.isFinite(g.updatedAt) || g.updatedAt < g.createdAt) continue;
    seen.add(g.id);
    groups.push({ id: g.id, name, stops, createdAt: g.createdAt, updatedAt: g.updatedAt });
  }
  return groups;
}
