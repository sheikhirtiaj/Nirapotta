import { NextRequest, NextResponse } from "next/server";
import { isDashboardAuthenticated } from "@/lib/dashboard-auth";

export async function GET(request: NextRequest) {
  return NextResponse.json({ ok: true, authenticated: isDashboardAuthenticated(request) });
}
