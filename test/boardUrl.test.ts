import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoardUrl } from "@/components/useBoardUrl";
import { useBoard } from "@/lib/store";

const hooks = vi.hoisted(() => ({
  param: null as string | null,
  effect: null as (() => void | (() => void)) | null,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(hooks.param === null ? "" : { board: hooks.param }),
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useEffect: (effect: () => void | (() => void)) => { hooks.effect = effect; },
}));

let cleanup: (() => void) | undefined;
let location: { href: string };
let replaceState: ReturnType<typeof vi.fn>;

function BoardHarness() {
  useBoardUrl();
}

function mount(param: string | null) {
  cleanup?.();
  hooks.param = param;
  BoardHarness();
  cleanup = hooks.effect?.() || undefined;
}

beforeEach(() => {
  useBoard.setState({ ids: [], stops: {}, tab: "stop" });
  location = { href: "https://example.com/?other=keep#map" };
  replaceState = vi.fn((_state, _title, url: URL) => { location.href = url.href; });
  vi.stubGlobal("window", { location, history: { state: { existing: true }, replaceState } });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
});

describe("board URL lifecycle", () => {
  it("hydrates ids before writing and keeps unrelated parameters, hash, and history state", () => {
    location.href = "https://example.com/?other=keep&board=1_1040,junk,1_578,1_1040#map";
    mount("1_1040,junk,1_578,1_1040");
    expect(useBoard.getState().ids).toEqual(["1_1040", "1_578"]);
    expect(useBoard.getState().tab).toBe("board");
    expect(new URL(location.href).searchParams.get("board")).toBe("1_1040,1_578");
    expect(new URL(location.href).searchParams.get("other")).toBe("keep");
    expect(new URL(location.href).hash).toBe("#map");
    expect(replaceState.mock.calls[0][0]).toEqual({ existing: true });
  });

  it("synchronously reflects adds/removals/clear without creating history entries", () => {
    mount(null);
    useBoard.getState().setIds(["1_1", "1_2"]);
    expect(new URL(location.href).searchParams.get("board")).toBe("1_1,1_2");
    useBoard.getState().removeStop("1_1");
    expect(new URL(location.href).searchParams.get("board")).toBe("1_2");
    useBoard.getState().setIds([]);
    expect(location.href).toBe("https://example.com/?other=keep#map");
    expect(replaceState).toHaveBeenCalledTimes(3);
  });

  it("adopts navigation changes and unsubscribes when unmounted", () => {
    location.href = "https://example.com/?board=1_1";
    mount("1_1");
    location.href = "https://example.com/?board=1_2";
    mount("1_2");
    expect(useBoard.getState().ids).toEqual(["1_2"]);
    expect(useBoard.getState().stops).toEqual({});
    cleanup?.();
    cleanup = undefined;
    useBoard.getState().setIds(["1_3"]);
    expect(new URL(location.href).searchParams.get("board")).toBe("1_2");
  });

  it("lets Next update search params rather than treating the write as internal navigation", () => {
    window.history.state.__NA = true;
    window.history.state._N = true;
    mount(null);
    useBoard.getState().setIds(["1_1"]);
    expect(replaceState.mock.calls[0][0]).toEqual({ existing: true });
  });

  it("ignores a delayed search-param render after a newer board edit", () => {
    mount(null);
    useBoard.getState().setIds(["1_1", "1_2"]);
    useBoard.getState().removeStop("1_1");
    mount("1_1,1_2");
    expect(useBoard.getState().ids).toEqual(["1_2"]);
    expect(new URL(location.href).searchParams.get("board")).toBe("1_2");
  });
});
