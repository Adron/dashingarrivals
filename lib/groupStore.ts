// Server-only durable group storage. Never fall back to instance memory:
// a successful save must survive a restart and be visible on other instances.

import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { config } from "@/lib/config";
import { sanitizeGroups, validGroupId, type StopGroup } from "@/lib/stopGroups";

export const GROUP_STORAGE_FULL_MESSAGE =
  "Your account can't hold more groups. Delete one to save this.";

// Per-write transport guard, not an account quota or a group-count cap.
export const MAX_GROUP_WRITE_BYTES = 9_000_000;

export class GroupStorageFullError extends Error {
  constructor() {
    super(GROUP_STORAGE_FULL_MESSAGE);
    this.name = "GroupStorageFullError";
  }
}

export class GroupStorageUnavailableError extends Error {
  constructor() {
    super("Group storage is unavailable right now. Try again later.");
    this.name = "GroupStorageUnavailableError";
  }
}

export class GroupAccessRevokedError extends Error {
  constructor() {
    super("Your account doesn't have access to Dashing Arrivals yet.");
    this.name = "GroupAccessRevokedError";
  }
}

// The marker cannot collide with a valid group id. Lua serializes cleanup and
// writes so an in-flight save cannot recreate data after a deletion webhook.
const REVOKED_FIELD = "!revoked";
const SAVE_GROUP = `
if redis.call("HEXISTS", KEYS[1], "${REVOKED_FIELD}") == 1 then return 0 end
redis.call("HSET", KEYS[1], ARGV[1], ARGV[2])
return 1`;
// Use the signed event's immutable creation time, not the delivery timestamp.
// Equal-time grants cannot override revocation; repeated events are no-ops.
const EVENT_ORDER = `
local previous = tonumber(redis.call("HGET", KEYS[1], "!event_time") or "-1")
local incoming = tonumber(ARGV[1])
if incoming < previous then return 0 end
if incoming == previous then
  if redis.call("HGET", KEYS[1], "!event_id") == ARGV[2] then return 0 end
  if ARGV[3] == "grant" then return 0 end
end
`;
const FORGET_GROUPS = EVENT_ORDER + `
redis.call("DEL", KEYS[1])
redis.call("HSET", KEYS[1], "${REVOKED_FIELD}", "1", "!event_time", ARGV[1], "!event_id", ARGV[2])
return 1`;
const RESTORE_ACCESS = EVENT_ORDER + `
redis.call("HDEL", KEYS[1], "${REVOKED_FIELD}")
redis.call("HSET", KEYS[1], "!event_time", ARGV[1], "!event_id", ARGV[2])
return 1`;

export interface GroupLifecycleEvent {
  id: string;
  createdAt: number;
}

let redis: Redis | undefined;

function client(): Redis {
  if (!config.kvUrl || !config.kvToken) throw new GroupStorageUnavailableError();
  return (redis ??= new Redis({ url: config.kvUrl, token: config.kvToken }));
}

function key(userId: string): string {
  if (!userId) throw new Error("A user id is required for group storage.");
  const hash = createHash("sha256").update(`dashingarrivals:${userId}`).digest("hex");
  return `groups:u:${hash}`;
}

async function operation<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    // Do not turn rate limits, credentials, or network failures into "full".
    if (err instanceof Error && /max (?:request|single record) size exceeded|(?:DB|database) (?:capacity|storage) quota exceeded|\bOOM\b|maxmemory/i.test(err.message)) {
      throw new GroupStorageFullError();
    }
    throw err;
  }
}

/** Callers must authorize userId using the Substratal session, never request input. */
export async function list(userId: string): Promise<StopGroup[]> {
  const userKey = key(userId);
  let cursor = "0";
  const values: unknown[] = [];
  do {
    const [next, fields] = await operation(() => client().hscan(userKey, cursor, { count: 100 }));
    for (let i = 1; i < fields.length; i += 2) values.push(fields[i]);
    cursor = String(next);
  } while (cursor !== "0");
  return sanitizeGroups(values);
}

export async function save(userId: string, group: StopGroup): Promise<void> {
  const userKey = key(userId);
  const clean = sanitizeGroups([group])[0];
  if (!clean) throw new Error("Invalid stop group.");
  const json = JSON.stringify(clean);
  if (Buffer.byteLength(json, "utf8") > MAX_GROUP_WRITE_BYTES) throw new GroupStorageFullError();
  const saved = await operation(() => client().eval<string[], number>(SAVE_GROUP, [userKey], [clean.id, json]));
  if (!saved) throw new GroupAccessRevokedError();
}

export async function remove(userId: string, id: string): Promise<void> {
  const userKey = key(userId);
  if (!validGroupId(id)) throw new Error("Invalid stop group id.");
  await operation(() => client().hdel(userKey, id));
}

/** Idempotent cleanup for signed revocation and account-deletion webhooks. */
export async function forgetGroups(userId: string, event: GroupLifecycleEvent): Promise<void> {
  const userKey = key(userId);
  await operation(() => client().eval(FORGET_GROUPS, [userKey], [String(event.createdAt), event.id, "revoke"]));
}

/** Re-enable saving only after a signed access.granted event. */
export async function restoreGroupAccess(userId: string, event: GroupLifecycleEvent): Promise<void> {
  const userKey = key(userId);
  await operation(() => client().eval(RESTORE_ACCESS, [userKey], [String(event.createdAt), event.id, "grant"]));
}
