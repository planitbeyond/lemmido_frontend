import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// A quick first gate for the staff portals: no session cookie at all → their login
// page. Only checks the cookie is there; the portal layouts check the role on the
// server (lib/staff.ts) and the API checks it again on every call.
export function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const portal = pathname.startsWith("/admin") ? "admin" : "helper";
    if (pathname === `/${portal}/login`) return NextResponse.next();
    if (getSessionCookie(request)) return NextResponse.next();

    const login = new URL(`/${portal}/login`, request.url);
    if (pathname !== `/${portal}`) login.searchParams.set("callbackURL", pathname);
    return NextResponse.redirect(login);
}

export const config = {
    matcher: ["/admin", "/admin/:path*", "/helper", "/helper/:path*"],
};
