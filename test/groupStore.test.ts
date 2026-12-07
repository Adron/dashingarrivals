import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "@/lib/config";
import { errorMessage } from "@/lib/accountApi";
import {
  forgetGroups,
  GroupAccessRevokedError,
  GroupStorageFullError,
  GROUP_STORAGE_FULL_MESSAGE,
  list,
  remove,
  restoreGroupAccess,
  save,
} from "@/lib/groupStore";
import { sanitizeGroups, type StopGroup } from "@/lib/stopGroups";

vi.mock("@/lib/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/config")>();
  return { config: { ...actual.config, kvUrl: "https://redis.example.com", kvToken: "test" } };
});

function group(n: number): StopGroup {
  return {
    id: `group-${n}`,
    name: `Commute ${n}`,
    stops: Array.from({ length: 5 }, (_, i) => ({
      id: `1_${n * 5 + i}`, code: String(i), name: "Pine St & 3rd Ave",
      lat: 47.6, lon: -122.3, direction: "N",
    })),
    createdAt: 1,
    updatedAt: 2,
  };
}

let hashes: Map<string, Map<string, string>>;
let commands: (string | number)[][];
let failure: string | undefined;

// Exercise the real Upstash SDK's REST serialization and deserialization.
function execute(command: (string | number)[]) {
  commands.push(command);
  if (commands.length > 2000) throw new Error("Unexpected repeated Redis requests");
  if (failure) return { error: failure };
  const [op, key, ...args] = command.map(String);
  const hash = hashes.get(key) ?? new Map<string, string>();
  switch (op.toLowerCase()) {
    case "eval": {
      const [, userKey, ...params] = args;
      const data = hashes.get(userKey) ?? new Map<string, string>();
      if (key.includes("local previous")) {
        const [time, id, action] = params;
        const previous = Number(data.get("!event_time") ?? -1);
        if (Number(time) < previous) return { result: 0 };
        if (Number(time) === previous && (data.get("!event_id") === id || action === "grant")) {
          return { result: 0 };
        }
        if (action === "revoke") {
          data.clear();
          data.set("!revoked", "1");
        } else {
          data.delete("!revoked");
        }
        data.set("!event_time", time);
        data.set("!event_id", id);
      } else {
        if (data.has("!revoked")) return { result: 0 };
        data.set(params[0], params[1]);
      }
      hashes.set(userKey, data);
      return { result: 1 };
    }
    case "hset":
      for (let i = 0; i < args.length; i += 2) hash.set(args[i], args[i + 1]);
      hashes.set(key, hash);
      return { result: 1 };
    case "hscan": {
      const start = Number(args[0]);
      const end = start + 100;
      return { result: [end >= hash.size ? "0" : String(end), [...hash].slice(start, end).flat()] };
    }
    case "hdel":
      return { result: Number(hash.delete(args[0])) };
    case "del":
      return { result: Number(hashes.delete(key)) };
    default:
      throw new Error(`Unexpected Redis command: ${op}`);
  }
}

beforeEach(() => {
  hashes = new Map();
  commands = [];
  failure = undefined;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const encode = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(encode) :
        typeof value === "string" ? Buffer.from(value).toString("base64") : value;
    const respond = (command: (string | number)[]) => {
      const response = execute(command);
      return "error" in response ? response : { result: encode(response.result) };
    };
    const result = Array.isArray(body[0]) ? body.map(respond) : respond(body);
    return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe("group storage", () => {
  it("round trips, replaces and removes a group without touching another account", async () => {
    expect(await list("alice")).toEqual([]);
    await save("alice", group(1));
    await save("bob", group(1));
    await save("alice", { ...group(1), name: "Evening", updatedAt: 3 });
    expect(await list("alice")).toEqual([{ ...group(1), name: "Evening", updatedAt: 3 }]);
    expect(await list("bob")).toEqual([group(1)]);
    await remove("alice", group(1).id);
    await remove("alice", group(1).id);
    expect(await list("alice")).toEqual([]);
    expect(await list("bob")).toEqual([group(1)]);
    expect([...hashes.keys()].every((k) => /^groups:u:[a-f0-9]{64}$/.test(k))).toBe(true);
  });

  it("saves the 100th group and keeps a list larger than 250 KB whole", async () => {
    const groups = Array.from({ length: 500 }, (_, n) => group(n));
    expect(Buffer.byteLength(JSON.stringify(groups))).toBeGreaterThan(250_000);
    await Promise.all(groups.map((g) => save("alice", g)));
    expect(await list("alice")).toEqual(groups);
    expect(commands.filter(([op]) => op === "eval")).toHaveLength(500);
    expect(commands.filter(([op]) => op === "hscan")).toHaveLength(5);
  });

  it("cleans up all groups idempotently and only for the specified user", async () => {
    await save("alice", group(1));
    await save("bob", group(2));
    await forgetGroups("alice", { id: "revoked-1", createdAt: 1000 });
    await forgetGroups("alice", { id: "revoked-1", createdAt: 1000 });
    expect(await list("alice")).toEqual([]);
    expect(await list("bob")).toEqual([group(2)]);
  });

  it("blocks an already-authorized save after cleanup until access is granted again", async () => {
    await save("alice", group(1));
    await forgetGroups("alice", { id: "revoked-1", createdAt: 1000 });
    const err = await save("alice", group(2)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GroupAccessRevokedError);
    expect(errorMessage(err)).toMatchObject({ status: 403, code: "entitlement_required" });
    expect(await list("alice")).toEqual([]);
    await restoreGroupAccess("alice", { id: "granted-2", createdAt: 2000 });
    await restoreGroupAccess("alice", { id: "granted-2", createdAt: 2000 });
    await save("alice", group(3));
    expect(await list("alice")).toEqual([group(3)]);
  });

  it("ignores retried and older lifecycle events without deleting newer groups", async () => {
    await forgetGroups("alice", { id: "revoked-1", createdAt: 1000 });
    await restoreGroupAccess("alice", { id: "granted-2", createdAt: 2000 });
    await save("alice", group(3));
    await forgetGroups("alice", { id: "revoked-1", createdAt: 1000 });
    expect(await list("alice")).toEqual([group(3)]);
    await forgetGroups("alice", { id: "deleted-3", createdAt: 3000 });
    await restoreGroupAccess("alice", { id: "granted-2", createdAt: 2000 });
    await restoreGroupAccess("alice", { id: "same-time-grant", createdAt: 3000 });
    await expect(save("alice", group(4))).rejects.toBeInstanceOf(GroupAccessRevokedError);
    expect(await list("alice")).toEqual([]);
  });

  it.each([
    "ERR max request size exceeded",
    "ERR max single record size exceeded",
    "ERR DB capacity quota exceeded",
    "ERR database capacity quota exceeded",
    "OOM command not allowed when used memory > 'maxmemory'.",
  ])("maps backend capacity failures to the storage-full message: %s", async (message) => {
    await save("alice", group(1));
    failure = message;
    const err = await save("alice", group(2)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GroupStorageFullError);
    expect(errorMessage(err)).toEqual({
      status: 413, code: "group_storage_full", message: GROUP_STORAGE_FULL_MESSAGE,
    });
    failure = undefined;
    expect(await list("alice")).toEqual([group(1)]);
  });

  it("does not describe a rate limit as full storage", async () => {
    failure = "ERR max requests limit exceeded";
    await expect(save("alice", group(1))).rejects.not.toBeInstanceOf(GroupStorageFullError);
  });

  it("fails closed without Redis configuration instead of losing durable data", async () => {
    const url = config.kvUrl;
    config.kvUrl = "";
    try {
      const err = await save("alice", group(1)).catch((e: unknown) => e);
      expect(errorMessage(err)).toMatchObject({ status: 503, code: "group_storage_unavailable" });
      expect(commands).toEqual([]);
    } finally {
      config.kvUrl = url;
    }
  });
});

describe("group sanitization", () => {
  it("caps names and stops, deduplicates ids/stops, but never caps group count", () => {
    const g = group(1);
    const dirty = { ...g, name: `  ${"x".repeat(50)}  `, stops: [...g.stops, ...group(2).stops] };
    const cleaned = sanitizeGroups([dirty, g, null, { ...g, id: "invalid:id" }]);
    expect(cleaned).toEqual([{ ...g, name: "x".repeat(40) }]);
    expect(sanitizeGroups(Array.from({ length: 1000 }, (_, n) => group(n)))).toHaveLength(1000);
    expect(sanitizeGroups([{ ...g, stops: [g.stops[0], g.stops[0]] }])[0].stops).toHaveLength(1);
  });

  it("rejects missing stops, empty names, invalid timestamps and malformed groups", () => {
    const g = group(1);
    expect(sanitizeGroups([
      {}, { ...g, name: " " }, { ...g, stops: [] }, { ...g, createdAt: NaN },
      { ...g, updatedAt: Infinity }, { ...g, updatedAt: 0 },
    ])).toEqual([]);
  });
});
