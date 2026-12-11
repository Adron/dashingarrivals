import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatBoardParam,
  MAX_BOARD_STOPS,
  parseBoardParam,
  validateStopIds,
  type BoardStop,
} from "@/lib/board";
import { mergeArrivals, stopLabel } from "@/lib/mergeArrivals";
import { useBoard } from "@/lib/store";
import type { Arrival, BatchArrivals } from "@/lib/types";

const T = 1_700_000_000_000;

const stop = (id: string, name = `Stop ${id}`, code = id.split("_")[1]): BoardStop => ({
  id,
  code,
  name,
  lat: 47.6,
  lon: -122.3,
});

const arrival = (minutes: number, route = "1"): Arrival => ({
  routeShortName: route,
  headsign: "Downtown",
  predicted: true,
  arrivalTime: T + minutes * 60_000,
  scheduledTime: T + minutes * 60_000,
  mode: "bus",
});

describe("parseBoardParam", () => {
  it("keeps valid ids in order, without duplicates", () => {
    expect(parseBoardParam("1_1040, 40_C15,1_1040")).toEqual(["1_1040", "40_C15"]);
  });

  it("ignores junk and keeps at most 5", () => {
    expect(parseBoardParam("x,<script>,1_1,,1_2,1_3,1_4,1_5,1_6")).toEqual([
      "1_1",
      "1_2",
      "1_3",
      "1_4",
      "1_5",
    ]);
    expect(parseBoardParam(null)).toEqual([]);
  });

  it("round-trips with formatBoardParam", () => {
    expect(parseBoardParam(formatBoardParam(["1_578", "40_1108"]))).toEqual(["1_578", "40_1108"]);
  });
});

describe("validateStopIds", () => {
  it("accepts 1–5 valid ids", () => {
    expect(validateStopIds("1_578,40_1108")).toEqual({ ids: ["1_578", "40_1108"] });
  });

  it("rejects none, too many, and bad ids", () => {
    expect(validateStopIds("")).toHaveProperty("error");
    expect(validateStopIds("1_1,1_2,1_3,1_4,1_5,1_6")).toHaveProperty("error");
    expect(validateStopIds("1_1,nope")).toEqual({ error: "invalid stop id: nope" });
  });
});

describe("mergeArrivals", () => {
  const stops = [stop("1_578", "Pine St & 3rd Ave"), stop("40_1108", "Westlake")];

  it("merges every stop's arrivals into one timeline, tagged with its stop", () => {
    const batch: BatchArrivals = {
      "1_578": { arrivals: [arrival(2), arrival(9)] },
      "40_1108": { arrivals: [arrival(5, "1 Line")] },
    };
    const timeline = mergeArrivals(batch, stops);
    expect(timeline.map((a) => [a.stopIndex, a.routeShortName])).toEqual([
      [1, "1"],
      [2, "1 Line"],
      [1, "1"],
    ]);
    expect(timeline[1].stopLabel).toBe("Westlake (#1108)");
  });

  it("leaves out a stop that failed and keeps the rest", () => {
    const batch: BatchArrivals = {
      "1_578": { error: "HTTP 429" },
      "40_1108": { arrivals: [arrival(5)] },
    };
    expect(mergeArrivals(batch, stops).map((a) => a.stopId)).toEqual(["40_1108"]);
  });

  it("labels stops without a number by name only", () => {
    expect(stopLabel({ name: "Colman Dock", code: "" })).toBe("Colman Dock");
  });
});

describe("useBoard", () => {
  beforeEach(() => useBoard.getState().clear());

  it("adds stops up to the limit and reports duplicates", () => {
    const { add } = useBoard.getState();
    expect(add(stop("1_1"))).toBe("added");
    expect(add(stop("1_1"))).toBe("duplicate");
    for (let i = 2; i <= MAX_BOARD_STOPS; i++) add(stop(`1_${i}`));
    expect(add(stop("1_99"))).toBe("full");
    expect(useBoard.getState().stops).toHaveLength(MAX_BOARD_STOPS);
  });

  it("removes a stop and keeps the others in order", () => {
    const { add, remove } = useBoard.getState();
    add(stop("1_1"));
    add(stop("1_2"));
    add(stop("1_3"));
    remove("1_2");
    expect(useBoard.getState().stops.map((s) => s.id)).toEqual(["1_1", "1_3"]);
  });
});

describe("GET /api/arrivals", () => {
  beforeEach(() => vi.resetModules());

  async function call(query: string, impl: (id: string) => Promise<unknown>) {
    vi.doMock("@/lib/arrivalsCache", () => ({ getStopArrivals: vi.fn(impl) }));
    const { GET } = await import("@/app/api/arrivals/route");
    return GET(new Request(`http://test/api/arrivals${query}`));
  }

  it("answers each stop, with an error for one that failed", async () => {
    const res = await call("?stops=1_578,40_1108", async (id) => {
      if (id === "1_578") throw new Error("HTTP 429");
      return { arrivals: [] };
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      "1_578": { error: "HTTP 429" },
      "40_1108": { arrivals: [] },
    });
  });

  it("rejects a bad request without calling upstream", async () => {
    const upstream = vi.fn();
    for (const q of ["", "?stops=", "?stops=1_1,1_2,1_3,1_4,1_5,1_6", "?stops=bad"]) {
      const res = await call(q, upstream);
      expect(res.status).toBe(400);
    }
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe("getStopArrivals", () => {
  beforeEach(() => {
    vi.doUnmock("@/lib/arrivalsCache");
    vi.resetModules();
  });

  it("shares one upstream call between concurrent and repeat requests", async () => {
    const fetchArrivals = vi.fn(async () => ({ arrivals: [arrival(3)] }));
    vi.doMock("@/lib/oba", () => ({ fetchArrivals }));
    const { getStopArrivals } = await import("@/lib/arrivalsCache");
    await Promise.all([getStopArrivals("1_578"), getStopArrivals("1_578")]);
    await getStopArrivals("1_578");
    expect(fetchArrivals).toHaveBeenCalledTimes(1);
    await getStopArrivals("40_1108");
    expect(fetchArrivals).toHaveBeenCalledTimes(2);
  });
});
