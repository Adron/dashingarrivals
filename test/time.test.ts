import { describe, expect, it } from "vitest";
import { formatArrival, formatCountdown, formatDeviation, minutesUntil } from "@/lib/time";

const NOW = 1_700_000_000_000;

describe("minutesUntil", () => {
  it("rounds to the nearest minute", () => {
    expect(minutesUntil(NOW + 5 * 60_000, NOW)).toBe(5);
    expect(minutesUntil(NOW + 90_000, NOW)).toBe(2); // 1.5 min rounds to 2
    expect(minutesUntil(NOW - 60_000, NOW)).toBe(-1);
  });
});

describe("formatCountdown", () => {
  it("shows Due for past/imminent and 'N min' otherwise", () => {
    expect(formatCountdown(NOW, NOW)).toBe("Due");
    expect(formatCountdown(NOW - 30_000, NOW)).toBe("Due");
    expect(formatCountdown(NOW + 60_000, NOW)).toBe("1 min");
    expect(formatCountdown(NOW + 12 * 60_000, NOW)).toBe("12 min");
  });
});

describe("formatArrival", () => {
  const TZ = "America/Los_Angeles";
  it("adds the clock time only past 30 minutes", () => {
    expect(formatArrival(NOW + 30 * 60_000, NOW, TZ)).toBe("30 min");
    // NOW is 2023-11-14 22:13:20 UTC = 2:13 PM Pacific.
    expect(formatArrival(NOW + 52 * 60_000, NOW, TZ)).toBe("52 min · 3:05 PM");
  });
});

describe("formatDeviation", () => {
  it("describes lateness to the nearest minute", () => {
    expect(formatDeviation(20_000)).toBe("on time");
    expect(formatDeviation(-20_000)).toBe("on time");
    expect(formatDeviation(180_000)).toBe("3 min late");
    expect(formatDeviation(-60_000)).toBe("1 min early");
  });
});
