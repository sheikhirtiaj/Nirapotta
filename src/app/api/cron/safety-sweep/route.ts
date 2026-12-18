import { NextRequest, NextResponse } from "next/server";
import { runDeadManSweep, runShiftEndPromptSweep } from "@/lib/nirapotta-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Optional external scheduler endpoint.
 * Configure a 1-minute cron and set NIRAPOTTA_CRON_SECRET in the host.
 * The dashboard also runs these sweeps during local demonstrations.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.NIRAPOTTA_CRON_SECRET || process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false, message: "NIRAPOTTA_CRON_SECRET is not configured." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, message: "Unauthorised." }, { status: 401 });
  }
  const overdueEscalations = await runDeadManSweep();
  const shiftPromptsSent = await runShiftEndPromptSweep();
  return NextResponse.json({ ok: true, overdueEscalations, shiftPromptsSent, checkedAt: new Date().toISOString() });
}
