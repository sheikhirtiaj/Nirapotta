import { NextResponse } from "next/server";
import { smsReportHandler } from "@/lib/applink/callbacks-nextjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ statusCode: "S1000", statusDetail: "SMS delivery report callback is reachable" });
}
export function HEAD() { return new Response(null, { status: 200 }); }
export const POST = smsReportHandler;
