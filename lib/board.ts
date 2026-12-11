// The board: up to 5 stops whose arrivals show together as one timeline.
// It lives in the page URL (?board=1_1040,1_578), never in browser storage, so
// a reload or a shared link brings it back. Shared by client and server.

export const MAX_BOARD_STOPS = 5;

/** A stop on the board: the same fields as a saved stop. */
export type { FavoriteStop as BoardStop } from "@/lib/accountSettings";

/** A OneBusAway stop id: "<agencyId>_<stopId>", e.g. "1_1040" or "40_C15". */
const STOP_ID = /^\d{1,6}_[A-Za-z0-9._-]{1,48}$/;

export function isStopId(id: string): boolean {
  return STOP_ID.test(id);
}

/** Lenient read of ?board= for the page: drops junk and duplicates, keeps the first 5. */
export function parseBoardParam(value: string | null | undefined): string[] {
  const ids: string[] = [];
  for (const raw of (value ?? "").split(",")) {
    const id = raw.trim();
    if (isStopId(id) && !ids.includes(id)) ids.push(id);
    if (ids.length === MAX_BOARD_STOPS) break;
  }
  return ids;
}

/** The ?board= value for a list of stop ids (empty string for none). */
export function formatBoardParam(ids: string[]): string {
  return ids.join(",");
}

/** Strict read of ?stops= for the batch arrivals API. */
export function validateStopIds(
  value: string | null | undefined,
): { ids: string[] } | { error: string } {
  const ids = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return { error: "stops is required: 1–5 comma-separated stop ids" };
  if (ids.length > MAX_BOARD_STOPS) return { error: `at most ${MAX_BOARD_STOPS} stops` };
  const bad = ids.find((id) => !isStopId(id));
  if (bad) return { error: `invalid stop id: ${bad.slice(0, 60)}` };
  return { ids: [...new Set(ids)] };
}
