import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const DASHBOARD_COOKIE = "nirapotta_dashboard_session";
export const DASHBOARD_SESSION_SECONDS = 8 * 60 * 60;

function getDashboardPassword(): string | null {
  if (process.env.NIRAPOTTA_DASHBOARD_PASSWORD) return process.env.NIRAPOTTA_DASHBOARD_PASSWORD;
  return process.env.NODE_ENV === "production" ? null : "nirapotta-demo-2026";
}

function getSessionSecret(): string | null {
  if (process.env.NIRAPOTTA_SESSION_SECRET) return process.env.NIRAPOTTA_SESSION_SECRET;
  return process.env.NODE_ENV === "production" ? null : "local-only-session-secret-change-before-deploy";
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyDashboardPassword(candidate: string): boolean {
  const expected = getDashboardPassword();
  return Boolean(expected && safeEqual(candidate, expected));
}

export function createDashboardSession(): string {
  const secret = getSessionSecret();
  if (!secret) throw new Error("Set NIRAPOTTA_SESSION_SECRET in the deployment environment.");
  const expiresAt = Date.now() + DASHBOARD_SESSION_SECONDS * 1000;
  const signature = createHmac("sha256", secret).update(String(expiresAt)).digest("hex");
  return `${expiresAt}.${signature}`;
}

export function isValidDashboardSession(token?: string): boolean {
  if (!token) return false;
  const secret = getSessionSecret();
  if (!secret) return false;
  const [expiresText, suppliedSignature] = token.split(".");
  const expiresAt = Number(expiresText);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || !suppliedSignature) return false;
  const expected = createHmac("sha256", secret).update(String(expiresAt)).digest("hex");
  return safeEqual(suppliedSignature, expected);
}

export function isDashboardAuthenticated(request: NextRequest): boolean {
  return isValidDashboardSession(request.cookies.get(DASHBOARD_COOKIE)?.value);
}
