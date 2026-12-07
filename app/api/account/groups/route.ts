import { NextResponse } from "next/server";
import { errorResponse, jsonError, NO_STORE, readJson } from "@/lib/accountApi";
import * as groupStore from "@/lib/groupStore";
import { withAccessToken } from "@/lib/session";
import { sanitizeGroups, validGroupId } from "@/lib/stopGroups";
import { getSettings, getUser } from "@/lib/substratal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorized(fn: (userId: string) => Promise<NextResponse>): Promise<NextResponse> {
  try {
    const result = await withAccessToken(async (token) => {
      // Reading settings checks this app's entitlement, not merely a valid login.
      const [user] = await Promise.all([getUser(token), getSettings(token)]);
      return fn(user.id);
    });
    return result ?? jsonError(401, "signed_out", "Your session ended. Sign in again.");
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET() {
  return authorized(async (userId) =>
    NextResponse.json({ groups: await groupStore.list(userId) }, { headers: NO_STORE }),
  );
}

export async function PUT(req: Request) {
  return authorized(async (userId) => {
    const group = sanitizeGroups([(await readJson(req)).group])[0];
    if (!group) return jsonError(400, "invalid_group", "A group needs a name and 1–5 valid stops.");
    await groupStore.save(userId, group);
    return NextResponse.json({ group }, { headers: NO_STORE });
  });
}

export async function DELETE(req: Request) {
  return authorized(async (userId) => {
    const id = new URL(req.url).searchParams.get("id");
    if (!validGroupId(id)) return jsonError(400, "invalid_group", "A valid group id is required.");
    await groupStore.remove(userId, id);
    return NextResponse.json({ removed: id }, { headers: NO_STORE });
  });
}
