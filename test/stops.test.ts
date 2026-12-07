import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStop } from "@/lib/oba";
import { GET } from "@/app/api/stops/[id]/route";

afterEach(() => vi.unstubAllGlobals());

const get = (id: string) => GET(new Request("http://localhost/api/stops/" + encodeURIComponent(id)), {
  params: Promise.resolve({ id }),
});

describe("stop metadata", () => {
  it("hydrates name, code, direction, and position with a long cache TTL", async () => {
    const stop = { id: "1_1040", name: "Main", code: "1040", direction: "N", lat: 47.6, lon: -122.3 };
    const fetch = vi.fn().mockResolvedValue(Response.json({ code: 200, data: { entry: stop } }));
    vi.stubGlobal("fetch", fetch);
    const response = await get(stop.id);
    expect(await response.json()).toEqual({ ...stop, routeIds: [] });
    expect(response.headers.get("Cache-Control")).toContain("s-maxage=86400");
    expect(new URL(fetch.mock.calls[0][0]).pathname).toBe("/api/where/stop/1_1040.json");
    expect(fetch.mock.calls[0][1]).toEqual({ next: { revalidate: 86400 } });
  });

  it("rejects invalid ids without calling upstream", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await get("../secret")).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not return missing or malformed metadata as a stop", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ code: 404 })));
    expect((await get("1_missing")).status).toBe(404);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: { entry: { id: "1_1" } } })));
    await expect(fetchStop("1_1")).rejects.toThrow("Invalid stop response");
    expect((await get("1_1")).status).toBe(502);
  });
});
