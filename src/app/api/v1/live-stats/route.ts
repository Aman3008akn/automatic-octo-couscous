import { NextResponse } from "next/server";
import { getPublicLiveMetrics } from "@/server/live-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const metrics = await getPublicLiveMetrics();
    return NextResponse.json(
      { ok: true, data: metrics },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("API /api/v1/live-stats error:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to load live metrics" },
      { status: 500 }
    );
  }
}
