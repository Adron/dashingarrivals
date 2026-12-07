import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/substratal/webhook/route";
import { forgetGroups, restoreGroupAccess } from "@/lib/groupStore";
import { forgetUser } from "@/lib/popularRoutes";

vi.mock("@/lib/config", () => ({ config: { substratalWebhookSecrets: ["test-signing-secret"] } }));
vi.mock("@/lib/groupStore", () => ({ forgetGroups: vi.fn(), restoreGroupAccess: vi.fn() }));
vi.mock("@/lib/popularRoutes", () => ({ forgetUser: vi.fn() }));

const CREATED_AT = "2026-12-07T17:00:00.000Z";
const LIFECYCLE = { id: "event_1", createdAt: Date.parse(CREATED_AT) };

function delivery(type: string, userId: unknown = "usr_1", valid = true, createdAt: unknown = CREATED_AT) {
  const raw = JSON.stringify({ id: "event_1", type, created_at: createdAt, data: { user_id: userId } });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", valid ? "test-signing-secret" : "wrong")
    .update(`${t}.${raw}`).digest("hex");
  return new Request("https://example.com/api/substratal/webhook", {
    method: "POST", body: raw, headers: { "Substratal-Signature": `t=${t},v1=${sig}` },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("group webhook cleanup", () => {
  it("restores writes on a signed access grant without restoring deleted groups", async () => {
    expect((await POST(delivery("access.granted"))).status).toBe(200);
    expect(restoreGroupAccess).toHaveBeenCalledWith("usr_1", LIFECYCLE);
    expect(forgetGroups).not.toHaveBeenCalled();
    expect(forgetUser).not.toHaveBeenCalled();
  });

  it.each(["access.revoked", "user.deleted"])("cleans up on signed %s deliveries and retries safely", async (type) => {
    expect((await POST(delivery(type))).status).toBe(200);
    expect((await POST(delivery(type))).status).toBe(200);
    expect(forgetGroups).toHaveBeenNthCalledWith(1, "usr_1", LIFECYCLE);
    expect(forgetGroups).toHaveBeenNthCalledWith(2, "usr_1", LIFECYCLE);
    expect(forgetUser).toHaveBeenCalledWith("usr_1");
  });

  it("does not delete data for invalid signatures, unrelated events or malformed user ids", async () => {
    expect((await POST(delivery("user.deleted", "usr_1", false))).status).toBe(401);
    expect((await POST(delivery("role.removed"))).status).toBe(200);
    expect((await POST(delivery("user.deleted", {}))).status).toBe(200);
    expect(forgetGroups).not.toHaveBeenCalled();
    expect(forgetUser).not.toHaveBeenCalled();
  });

  it("returns 500 on a cleanup failure so the webhook is retried", async () => {
    vi.mocked(forgetGroups).mockRejectedValueOnce(new Error("Redis unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await POST(delivery("user.deleted"))).status).toBe(500);
      expect((await POST(delivery("user.deleted"))).status).toBe(200);
    } finally {
      log.mockRestore();
    }
  });

  it("does not apply lifecycle events without an immutable creation time", async () => {
    expect((await POST(delivery("access.granted", "usr_1", true, null))).status).toBe(400);
    expect(forgetGroups).not.toHaveBeenCalled();
    expect(restoreGroupAccess).not.toHaveBeenCalled();
  });
});
