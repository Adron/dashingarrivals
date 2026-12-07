// Small time helpers for arrival countdowns.

export function minutesUntil(ms: number, now: number = Date.now()): number {
  return Math.round((ms - now) / 60000);
}

/** "Due" / "1 min" / "12 min" countdown label. */
export function formatCountdown(ms: number, now: number = Date.now()): string {
  const m = minutesUntil(ms, now);
  if (m <= 0) return "Due";
  return `${m} min`;
}

/** Countdowns further out than this also show the clock time. */
export const CLOCK_AFTER_MIN = 30;

/** "7:42 PM" in the viewer's time zone (or the one given, for tests). */
export function formatClock(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(
    ms,
  );
}

/** The countdown, plus the clock time once it's more than 30 min away: "52 min · 7:42 PM". */
export function formatArrival(ms: number, now: number = Date.now(), timeZone?: string): string {
  const countdown = formatCountdown(ms, now);
  return minutesUntil(ms, now) > CLOCK_AFTER_MIN
    ? `${countdown} · ${formatClock(ms, timeZone)}`
    : countdown;
}

/** How a real-time arrival compares to its schedule: "on time", "3 min late", "1 min early". */
export function formatDeviation(deviationMs: number): string {
  const m = Math.round(deviationMs / 60000);
  if (m === 0) return "on time";
  return m > 0 ? `${m} min late` : `${-m} min early`;
}
