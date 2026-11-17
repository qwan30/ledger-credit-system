import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { verifySessionValue } from "@/lib/auth/cookie-crypto";

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "ledger_credit_session";

export async function middleware(request: NextRequest) {
  const requiresAuth =
    request.nextUrl.pathname.startsWith("/dashboard") ||
    request.nextUrl.pathname.startsWith("/transfers") ||
    request.nextUrl.pathname.startsWith("/credit-assessments");

  if (!requiresAuth) {
    return NextResponse.next();
  }

  const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const verifiedSession = await verifySessionValue(rawCookie);
  if (verifiedSession?.accessToken) {
    return NextResponse.next();
  }

  const redirectResponse = NextResponse.redirect(new URL("/login", request.url));
  redirectResponse.cookies.delete(SESSION_COOKIE_NAME);
  return redirectResponse;
}

export const config = {
  matcher: ["/dashboard/:path*", "/transfers/:path*", "/credit-assessments/:path*"],
};
