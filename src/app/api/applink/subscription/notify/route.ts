import { NextResponse } from "next/server";
import { subscriptionNotificationHandler } from "@/lib/applink/callbacks-nextjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lightweight health response for portal-side URL probes. Subscription events
// themselves must continue to arrive through POST.
export function GET() {
  return NextResponse.json({
    statusCode: "S1000",
    statusDetail: "Request was successfully processed",
  }, { headers: { "Cache-Control": "no-store" } });
}

export function HEAD() {
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export const POST = subscriptionNotificationHandler;
