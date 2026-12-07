// GET /api/stops/[id] — stable metadata for a stop in a shared board URL.

import { NextResponse } from "next/server";
import { STOP_ID_PATTERN } from "@/lib/board";
import { fetchStop } from "@/lib/oba";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!STOP_ID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid stop id" }, { status: 400 });
  }
  try {
    const stop = await fetchStop(id);
    if (!stop) return NextResponse.json({ error: "Stop not found" }, { status: 404 });
    return NextResponse.json(stop, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch {
    return NextResponse.json({ error: "Could not load stop" }, { status: 502 });
  }
}
