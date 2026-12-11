import { describe, expect, it } from "vitest";
import { describeBearing, normalizeBearing, quarterTurn, screenAngle } from "@/lib/mapRotation";

describe("normalizeBearing", () => {
  it("maps any angle into (-180, 180]", () => {
    expect(normalizeBearing(0)).toBe(0);
    expect(normalizeBearing(180)).toBe(180);
    expect(normalizeBearing(-180)).toBe(180);
    expect(normalizeBearing(270)).toBe(-90);
    expect(normalizeBearing(-450)).toBe(-90);
    expect(normalizeBearing(725)).toBe(5);
  });
});

describe("quarterTurn", () => {
  it("steps a quarter at a time and wraps through south-up", () => {
    // Clockwise on screen = bearing decreases: north → west-up → south → east-up → north.
    expect(quarterTurn(0, "cw")).toBe(-90);
    expect(quarterTurn(-90, "cw")).toBe(180);
    expect(quarterTurn(180, "cw")).toBe(90);
    expect(quarterTurn(90, "cw")).toBe(0);
    expect(quarterTurn(0, "ccw")).toBe(90);
    expect(quarterTurn(90, "ccw")).toBe(180);
    expect(quarterTurn(180, "ccw")).toBe(-90);
    expect(quarterTurn(-90, "ccw")).toBe(0);
  });

  it("snaps an off-axis bearing to the next quarter", () => {
    expect(quarterTurn(30, "ccw")).toBe(90);
    expect(quarterTurn(30, "cw")).toBe(0);
    expect(quarterTurn(-135, "cw")).toBe(180);
    expect(quarterTurn(-135, "ccw")).toBe(-90);
  });

  it("ignores float noise around a quarter", () => {
    expect(quarterTurn(89.9999, "ccw")).toBe(180);
    expect(quarterTurn(90.0001, "cw")).toBe(0);
  });
});

describe("screenAngle", () => {
  const c = { x: 10, y: 10 };
  it("measures clockwise from straight up", () => {
    expect(screenAngle(c, { x: 10, y: 0 })).toBeCloseTo(0);
    expect(screenAngle(c, { x: 20, y: 10 })).toBeCloseTo(90);
    expect(Math.abs(screenAngle(c, { x: 10, y: 20 }))).toBeCloseTo(180);
    expect(screenAngle(c, { x: 0, y: 10 })).toBeCloseTo(-90);
  });
});

describe("describeBearing", () => {
  it("names quarter orientations and falls back to degrees", () => {
    expect(describeBearing(0)).toBe("North up (0°)");
    expect(describeBearing(-90)).toBe("West up (270°)");
    expect(describeBearing(180)).toBe("South up (180°)");
    expect(describeBearing(42.4)).toBe("Rotated (42°)");
  });
});
