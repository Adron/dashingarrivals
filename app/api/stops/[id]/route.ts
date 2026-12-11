// GET /api/stops/[id] — one stop's details (name, number, direction, position),
// used to rebuild a board from the stop ids in a ?board= link.

import { NextResponse } from "next/server";
import { isStopId } from "@/lib/board";
import { fetchStop } from "@/lib/oba";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isStopId(id)) {
    return NextResponse.json({ error: "invalid stop id" }, { status: 400 });
  }
  try {
    const stop = await fetchStop(id);
    if (!stop) return NextResponse.json({ error: "stop not found" }, { status: 404 });
    // Stops rarely change.
    return NextResponse.json(stop, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
