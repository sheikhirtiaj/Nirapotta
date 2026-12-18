import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "Nirapotta",
    status: "healthy",
    mode: process.env.APPLINK_MODE === "live" ? "live-configured" : "mock-demo",
    timestamp: new Date().toISOString(),
  }, { headers: { "Cache-Control": "no-store" } });
}
