import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoardArrivals } from "@/components/useBoardArrivals";
import { useBoard } from "@/lib/store";
import type { Stop } from "@/lib/types";

const hooks = vi.hoisted(() => ({
  effect: null as (() => void | (() => void)) | null,
  setResult: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useEffect: (effect: () => void | (() => void)) => { hooks.effect = effect; },
  useState: () => [null, hooks.setResult],
}));
vi.mock("@/lib/store", async (original) => {
  const actual = await original<typeof import("@/lib/store")>();
  return {
    ...actual,
    useBoard: Object.assign(
      (selector: (state: ReturnType<typeof actual.useBoard.getState>) => unknown) =>
        selector(actual.useBoard.getState()),
      actual.useBoard,
    ),
  };
});

function BoardHarness() {
  useBoardArrivals();
}

let cleanup: (() => void) | undefined;
let visibility: (() => void) | undefined;
let doc: { hidden: boolean; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> };
const stop = (id: string): Stop => ({ id, code: id, name: id, lat: 47, lon: -122, routeIds: [] });

beforeEach(() => {
  vi.useFakeTimers();
  hooks.setResult.mockClear();
  useBoard.setState({ ids: ["1_1", "1_2"], stops: {}, tab: "board" });
  doc = {
    hidden: false,
    addEventListener: vi.fn((_event, callback) => { visibility = callback; }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("document", doc);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  visibility = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  BoardHarness();
  cleanup = hooks.effect?.() || undefined;
}

describe("board hydration and polling", () => {
  it("hydrates stops once, isolates failures, and retries arrivals every 20 seconds", async () => {
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/arrivals")) {
        return path.includes("1_2") ? Response.json({}, { status: 502 }) : Response.json({ arrivals: [] });
      }
      return Response.json(stop(path.split("/").at(-1)!));
    });
    vi.stubGlobal("fetch", fetch);
    mount();
    await vi.advanceTimersByTimeAsync(0);
    expect(useBoard.getState().stops).toEqual({ "1_1": stop("1_1"), "1_2": stop("1_2") });
    expect(hooks.setResult.mock.lastCall?.[0]).toMatchObject({
      key: "1_1,1_2", arrivals: { "1_1": { arrivals: [] } }, errors: { "1_2": expect.any(String) },
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("pauses polling while hidden and resumes immediately when visible", async () => {
    const fetch = vi.fn(async (path: string) =>
      Response.json(path.endsWith("/arrivals") ? { arrivals: [] } : stop(path.split("/").at(-1)!)),
    );
    vi.stubGlobal("fetch", fetch);
    doc.hidden = true;
    mount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).not.toHaveBeenCalled();
    doc.hidden = false;
    visibility?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(4);
    doc.hidden = true;
    visibility?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(4);
    doc.hidden = false;
    visibility?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("aborts in-flight requests and ignores late results after unmount", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const signals: AbortSignal[] = [];
    vi.stubGlobal("fetch", vi.fn(async (path: string, options: RequestInit) => {
      signals.push(options.signal as AbortSignal);
      await gate;
      return Response.json(path.endsWith("/arrivals") ? { arrivals: [] } : stop(path.split("/").at(-1)!));
    }));
    mount();
    cleanup?.();
    cleanup = undefined;
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(useBoard.getState().stops).toEqual({});
    expect(hooks.setResult).not.toHaveBeenCalled();
    expect(doc.removeEventListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
  });
});
