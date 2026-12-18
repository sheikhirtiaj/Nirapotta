import { NextRequest, NextResponse } from "next/server";
import { createDashboardSession, DASHBOARD_COOKIE, DASHBOARD_SESSION_SECONDS, verifyDashboardPassword } from "@/lib/dashboard-auth";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid login request." }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!verifyDashboardPassword(password)) {
    return NextResponse.json({ ok: false, message: "Incorrect dashboard password." }, { status: 401 });
  }

  try {
    const response = NextResponse.json({ ok: true });
    response.cookies.set(DASHBOARD_COOKIE, createDashboardSession(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: DASHBOARD_SESSION_SECONDS,
    });
    return response;
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Login unavailable." }, { status: 503 });
  }
}
