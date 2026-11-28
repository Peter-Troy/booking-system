import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Quick check before owner-app pages load: no login cookie → go to the login page.
// This is only a shortcut for a better experience. The real check happens on the
// server for every page and action (src/lib/dal/staff.ts).
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/manage/login")) return NextResponse.next();

  if (!getSessionCookie(request, { cookiePrefix: "staff" })) {
    return NextResponse.redirect(new URL("/manage/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/manage", "/manage/:path*"],
};
