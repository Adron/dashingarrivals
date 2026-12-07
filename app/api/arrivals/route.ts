import { NextResponse } from "next/server";
import { fetchArrivals } from "@/lib/oba";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("stops") ?? "").split(",");
  if (ids.length > 5 || ids.some((id) => id.length > 80 || !/^\d+_[A-Za-z0-9.-]+$/.test(id))) {
    return NextResponse.json({ error: "Provide 1 to 5 valid stop IDs" }, { status: 400 });
  }

  const results = await Promise.all([...new Set(ids)].map(async (id) => {
    try {
      return [id, await fetchArrivals(id)] as const;
    } catch {
      return [id, { error: "Could not load arrivals" }] as const;
    }
  }));
  return NextResponse.json(Object.fromEntries(results), {
    headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20" },
  });
}
