import { NextResponse } from "next/server";
import { fetchFerryTerminals } from "@/lib/oba";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stops = await fetchFerryTerminals();
    return NextResponse.json({ stops }, {
      headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch {
    return NextResponse.json({ stops: [], error: "Could not load ferry terminals" }, { status: 502 });
  }
}
