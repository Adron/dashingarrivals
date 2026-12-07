import { afterEach, describe, expect, it, vi } from "vitest";
import { groupByMode } from "@/components/ArrivalList";
import { parseMinutesAfter } from "@/lib/config";
import { fetchArrivals, fetchFerryTerminals, toArrival } from "@/lib/oba";
import { routeMode } from "@/lib/routesLookup";

const T = 1_700_000_000_000;

describe("routeMode", () => {
  it("maps OBA route ids to our agency and the route's mode", () => {
    expect(routeMode("40_100479")).toEqual({ agency: "ST", mode: "train" }); // 1 Line
    expect(routeMode("40_SNDR_EV")).toEqual({ agency: "ST", mode: "train" }); // Sounder
    expect(routeMode("1_100336")).toEqual({ agency: "KCM", mode: "ferry" }); // Water Taxi
    expect(routeMode("1_100001")).toEqual({ agency: "KCM", mode: "bus" });
  });

  it("falls back to the agency default, then to bus", () => {
    expect(routeMode("1_NOT_A_ROUTE")).toEqual({ agency: "KCM", mode: "bus" });
    expect(routeMode("95_123")).toEqual({ agency: "WSF", mode: "ferry" });
    expect(routeMode("999_123")).toEqual({ mode: "bus" });
    expect(routeMode("")).toEqual({ mode: "bus" });
  });
});

describe("toArrival", () => {
  it("uses the prediction and reports how late it runs", () => {
    const a = toArrival({
      routeId: "40_100479",
      routeShortName: "1 Line",
      tripHeadsign: "Lynnwood",
      predicted: true,
      predictedArrivalTime: T + 180_000,
      scheduledArrivalTime: T,
    });
    expect(a).toMatchObject({
      predicted: true,
      arrivalTime: T + 180_000,
      scheduledTime: T,
      deviationMs: 180_000,
      mode: "train",
      agency: "ST",
    });
  });

  it("falls back to the schedule when there's no prediction", () => {
    const a = toArrival({
      routeId: "1_100001",
      routeShortName: "1",
      predicted: false,
      predictedArrivalTime: 0,
      scheduledArrivalTime: T,
    });

    expect(a.predicted).toBe(false);
    expect(a.arrivalTime).toBe(T);
    expect(a.deviationMs).toBeUndefined();
    expect(a.mode).toBe("bus");
  });

  it("uses ferry departure times and falls back to scheduled departures", () => {
    const raw = {
      routeId: "95_123", tripHeadsign: "Bainbridge Island",
      scheduledArrivalTime: T, scheduledDepartureTime: T + 60_000,
      predictedArrivalTime: T + 120_000, predictedDepartureTime: T + 180_000,
    };
    expect(toArrival({ ...raw, predicted: true })).toMatchObject({
      mode: "ferry", agency: "WSF", headsign: "Bainbridge Island",
      predicted: true, scheduledTime: T + 60_000, arrivalTime: T + 180_000,
      deviationMs: 120_000,
    });
    expect(toArrival({ ...raw, predicted: false })).toMatchObject({
      predicted: false, arrivalTime: T + 60_000,
    });
  });
});

describe("parseMinutesAfter", () => {
  it("accepts whole minutes from 5 to 180, else uses 60", () => {
    expect(parseMinutesAfter(undefined)).toBe(60);
    expect(parseMinutesAfter("")).toBe(60);
    expect(parseMinutesAfter("90")).toBe(90);
    expect(parseMinutesAfter("4")).toBe(60);
    expect(parseMinutesAfter("181")).toBe(60);
    expect(parseMinutesAfter("12.5")).toBe(60);
    expect(parseMinutesAfter("soon")).toBe(60);
  });
});

describe("fetchArrivals", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks OneBusAway for the configured look-ahead window", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { entry: { arrivalsAndDepartures: [] } } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await fetchArrivals("1_1040");
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe("/api/where/arrivals-and-departures-for-stop/1_1040.json");
    expect(url.searchParams.get("minutesAfter")).toBe("60");
  });

  it("requests a longer window for ferry terminals", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { entry: { arrivalsAndDepartures: [] } } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await fetchArrivals("95_SEA");
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get("minutesAfter")).toBe("180");
  });

  it("loads agency 95 terminal IDs and valid coordinates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { list: [
      { id: "95_SEA", name: "Seattle", lat: 47.6, lon: -122.34 },
      { id: "1_10", lat: 47.6, lon: -122.34 },
      { id: "95_BAD", lat: null, lon: -122.34 },
    ] } })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchFerryTerminals()).toEqual([{
      id: "95_SEA", name: "Seattle", code: "", lat: 47.6, lon: -122.34,
      direction: undefined, routeIds: [],
    }]);
    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe("/api/where/stops-for-agency/95.json");
  });
});

describe("groupByMode", () => {
  it("orders trains, buses, ferries and drops empty groups", () => {
    const base = { routeShortName: "", headsign: "", predicted: false, scheduledTime: T };
    const groups = groupByMode([
      { ...base, arrivalTime: T + 1, mode: "bus" },
      { ...base, arrivalTime: T + 2, mode: "train" },
      { ...base, arrivalTime: T + 3, mode: "bus" },
    ]);
    expect(groups.map((g) => g.mode)).toEqual(["train", "bus"]);
    expect(groups[1].arrivals.map((a) => a.arrivalTime)).toEqual([T + 1, T + 3]);
  });
});
