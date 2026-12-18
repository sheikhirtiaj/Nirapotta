import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    appName: "Nirapotta",
    applicationId: process.env.APPLINK_APP_ID || "APP_NIRAPOTTA_DEMO",
    applinkMode: process.env.APPLINK_MODE === "live" ? "live" : "mock",
    caasEnabled: Boolean(process.env.APPLINK_CAAS_DEBIT_URL && process.env.APPLINK_CAAS_OTP_VERIFY_URL),
    demoData: process.env.NIRAPOTTA_SEED_DEMO_DATA === "true" || process.env.NODE_ENV !== "production",
  }, { headers: { "Cache-Control": "no-store" } });
}
