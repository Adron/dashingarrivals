import { beforeEach, describe, expect, it } from "vitest";
import { boardLink, formatBoardParam, mergeBoardArrivals, parseBoardParam } from "@/lib/board";
import { useBoard } from "@/lib/store";
import type { Arrival, Stop } from "@/lib/types";

const stop = (id: string): Stop => ({ id, code: id, name: id, lat: 47.6, lon: -122.3, routeIds: [] });

describe("board URL format", () => {
  it("accepts OBA ids, deduplicates, ignores junk, and caps at five", () => {
    expect(parseBoardParam("1_1040,junk,1_1040, 1_578 ,40_a.B-2,1_a/b,2_3,3_4,4_5"))
      .toEqual(["1_1040", "1_578", "40_a.B-2", "2_3", "3_4"]);
  });

  it("handles missing, empty, and invalid parameters", () => {
    for (const value of [null, undefined, "", ",,../,x_1,1_,1_a?b,1_a#b,1_a%2Fb"]) {
      expect(parseBoardParam(value)).toEqual([]);
    }
  });

  it("formats and round-trips only valid unique ids", () => {
    const ids = ["1_1040", "1_578"];
    expect(formatBoardParam([...ids, "bad", ids[0]])).toBe("1_1040,1_578");
    expect(parseBoardParam(formatBoardParam(ids))).toEqual(ids);
    expect(new URL(boardLink("https://example.com/other?private=1", ids)).searchParams.get("board"))
      .toBe("1_1040,1_578");
    expect(boardLink("https://example.com", [])).toBe("https://example.com/");
  });
});

describe("in-memory board", () => {
  beforeEach(() => useBoard.setState({ ids: [], stops: {}, tab: "stop" }));

  it("adds, deduplicates, limits, removes, and clears stops", () => {
    for (let i = 1; i <= 6; i++) useBoard.getState().addStop(stop(`1_${i}`));
    useBoard.getState().addStop(stop("1_1"));
    expect(useBoard.getState().ids).toHaveLength(5);
    expect(useBoard.getState().stops["1_6"]).toBeUndefined();
    useBoard.getState().removeStop("1_1");
    expect(useBoard.getState().stops["1_1"]).toBeUndefined();
    useBoard.getState().setIds([]);
    expect(useBoard.getState().stops).toEqual({});
  });

  it("never restores a removed stop from an in-flight hydration", () => {
    useBoard.getState().setIds(["1_1", "1_2"]);
    useBoard.getState().removeStop("1_1");
    useBoard.getState().hydrateStop(stop("1_1"));
    expect(useBoard.getState().ids).toEqual(["1_2"]);
    expect(useBoard.getState().stops).toEqual({});
    useBoard.getState().hydrateStop(stop("1_2"));
    expect(useBoard.getState().stops["1_2"]).toEqual(stop("1_2"));
  });
});

it("merges every stop into one chronological timeline, retaining stop labels", () => {
  const arrival = (arrivalTime: number) => ({ arrivalTime }) as Arrival;
  const rows = mergeBoardArrivals([stop("1_1"), stop("1_2"), stop("1_3")], {
    "1_1": { arrivals: [arrival(300), arrival(100)] },
    "1_2": { arrivals: [arrival(200)] },
  });
  expect(rows.map((r) => [r.stop.id, r.arrival.arrivalTime]))
    .toEqual([["1_1", 100], ["1_2", 200], ["1_1", 300]]);
});
