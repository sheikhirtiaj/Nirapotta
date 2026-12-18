import { NextResponse } from "next/server";
import { smsReceiveHandler } from "@/lib/applink/callbacks-nextjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ statusCode: "S1000", statusDetail: "SMS receive callback is reachable" });
}
export function HEAD() { return new Response(null, { status: 200 }); }
export const POST = smsReceiveHandler;
