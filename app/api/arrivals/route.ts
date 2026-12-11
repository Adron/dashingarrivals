// GET /api/arrivals?stops=1_1040,1_578 — arrivals for up to 5 stops at once,
// for the board. Each stop is fetched through the per-stop cache
// (lib/arrivalsCache.ts); a stop that fails comes back as { error } without
// failing the others.

import { NextResponse } from "next/server";
import { getStopArrivals } from "@/lib/arrivalsCache";
import { validateStopIds } from "@/lib/board";
import type { BatchArrivals } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const parsed = validateStopIds(new URL(req.url).searchParams.get("stops"));
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const results = await Promise.allSettled(parsed.ids.map((id) => getStopArrivals(id)));
  const body: BatchArrivals = {};
  parsed.ids.forEach((id, i) => {
    const r = results[i];
    body[id] =
      r.status === "fulfilled"
        ? r.value
        : { error: r.reason instanceof Error ? r.reason.message : String(r.reason) };
  });

  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20" },
  });
}
