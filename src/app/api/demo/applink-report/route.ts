import { NextRequest, NextResponse } from "next/server";
import { isDashboardAuthenticated } from "@/lib/dashboard-auth";


export async function GET(request: NextRequest) {
  if (!isDashboardAuthenticated(request)) {
    return NextResponse.json({ ok: false, message: "Dashboard login required.", calls: [] }, { status: 401 });
  }
  if (process.env.APPLINK_MODE !== "mock") {
    return NextResponse.json({ ok: false, mode: "LIVE_OR_UNCONFIGURED", calls: [] });
  }

  const configuredEndpoint = process.env.APPLINK_SMS_SEND_URL;
  if (!configuredEndpoint) {
    return NextResponse.json({ ok: false, mode: "MOCK_NOT_CONFIGURED", calls: [] });
  }

  try {
    const origin = new URL(configuredEndpoint).origin;
    const response = await fetch(`${origin}/__report`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Mock report returned HTTP ${response.status}`);
    const report = await response.json();
    return NextResponse.json(report);
  } catch (error) {
    return NextResponse.json({
      ok: false,
      mode: "MOCK_OFFLINE",
      message: error instanceof Error ? error.message : "Mock server unavailable",
      calls: [],
    });
  }
}
