import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PUT } from "@/app/api/account/groups/route";
import * as groupStore from "@/lib/groupStore";
import { withAccessToken } from "@/lib/session";
import { getSettings, getUser, SubstratalError } from "@/lib/substratal";

vi.mock("@/lib/groupStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/groupStore")>();
  return { ...actual, list: vi.fn(), save: vi.fn(), remove: vi.fn() };
});
vi.mock("@/lib/session", () => ({ withAccessToken: vi.fn() }));
vi.mock("@/lib/substratal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/substratal")>();
  return { ...actual, getUser: vi.fn(), getSettings: vi.fn() };
});

const group = {
  id: "group-1", name: "Commute",
  stops: [{ id: "1_1", code: "1", name: "Pine St", lat: 47.6, lon: -122.3 }],
  createdAt: 1, updatedAt: 2,
};

function request(body: unknown) {
  return new Request("https://example.com/api/account/groups", {
    method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(withAccessToken).mockImplementation(async (fn) => fn("session-token"));
  vi.mocked(getUser).mockResolvedValue({
    id: "usr_owner", email: "owner@example.com", displayName: null, emailVerified: true,
  });
  vi.mocked(getSettings).mockResolvedValue({ theme: null, favoriteRoutes: [], favoriteStops: [] });
  vi.mocked(groupStore.list).mockResolvedValue([group]);
});

describe("account group API", () => {
  it("uses the authenticated identity, never a caller-supplied user id", async () => {
    const saved = await PUT(request({ userId: "usr_victim", group }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ group });
    expect(groupStore.save).toHaveBeenCalledWith("usr_owner", group);
    const loaded = await GET();
    expect(await loaded.json()).toEqual({ groups: [group] });
    expect(loaded.headers.get("Cache-Control")).toBe("no-store");
    expect(groupStore.list).toHaveBeenCalledWith("usr_owner");
    const removed = await DELETE(new Request("https://example.com/api/account/groups?id=group-1"));
    expect(removed.status).toBe(200);
    expect(groupStore.remove).toHaveBeenCalledWith("usr_owner", "group-1");
    expect(getSettings).toHaveBeenCalledWith("session-token");
  });

  it("rejects signed-out reads and writes without accessing storage", async () => {
    vi.mocked(withAccessToken).mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await PUT(request({ group }))).status).toBe(401);
    expect((await DELETE(new Request("https://example.com/api/account/groups?id=group-1"))).status).toBe(401);
    expect(groupStore.list).not.toHaveBeenCalled();
    expect(groupStore.save).not.toHaveBeenCalled();
    expect(groupStore.remove).not.toHaveBeenCalled();
  });

  it("denies a valid login that no longer has app access", async () => {
    vi.mocked(getSettings).mockRejectedValue(new SubstratalError(403, "entitlement_required", "Revoked"));
    expect((await GET()).status).toBe(403);
    expect((await PUT(request({ group }))).status).toBe(403);
    expect((await DELETE(new Request("https://example.com/api/account/groups?id=group-1"))).status).toBe(403);
    expect(groupStore.list).not.toHaveBeenCalled();
    expect(groupStore.save).not.toHaveBeenCalled();
    expect(groupStore.remove).not.toHaveBeenCalled();
  });

  it("rejects malformed groups and delete ids", async () => {
    expect((await PUT(request({ group: { ...group, stops: [] } }))).status).toBe(400);
    expect((await PUT(request({}))).status).toBe(400);
    expect((await DELETE(new Request("https://example.com/api/account/groups"))).status).toBe(400);
    expect(groupStore.save).not.toHaveBeenCalled();
    expect(groupStore.remove).not.toHaveBeenCalled();
  });

  it("returns an actionable storage-full response and leaves generic failures distinct", async () => {
    vi.mocked(groupStore.save).mockRejectedValue(new groupStore.GroupStorageFullError());
    const response = await PUT(request({ group }));
    expect(response.status).toBe(413);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: { code: "group_storage_full", message: groupStore.GROUP_STORAGE_FULL_MESSAGE },
    });
    vi.mocked(groupStore.save).mockRejectedValue(new groupStore.GroupStorageUnavailableError());
    expect((await PUT(request({ group }))).status).toBe(503);
  });
});
