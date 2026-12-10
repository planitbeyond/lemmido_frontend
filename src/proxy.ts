import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { auth } from "./lib/auth";
import { canBook, homeFor } from "./lib/roles";

// Two jobs:
// 1. Staff portals (/admin, /helper): a quick first gate. No session cookie at all
//    → their login page. Only checks the cookie is there; the portal layouts check
//    the role on the server (lib/staff.ts) and the API checks it again on every call.
// 2. Customer pages (landing, booking forms, dashboard): only for people who can book.
//    Admins, and helpers who haven't signed up for a customer account, are sent to
//    their own portal. This only steers them; the API checks it again (NOT_A_CUSTOMER).
export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const hasSession = Boolean(getSessionCookie(request));

    if (isPortalPath(pathname)) {
        const portal = pathname.startsWith("/admin") ? "admin" : "helper";
        if (pathname === `/${portal}/login` || hasSession) return NextResponse.next();

        const login = new URL(`/${portal}/login`, request.url);
        if (pathname !== `/${portal}`) login.searchParams.set("callbackURL", pathname);
        return NextResponse.redirect(login);
    }

    // Customer page. Signed out: no session to look up, so no database query
    if (!hasSession) return NextResponse.next();
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        const user = session?.user as { role?: string | null; customerAccount?: boolean | null } | undefined;
        if (user && !canBook(user)) return NextResponse.redirect(new URL(homeFor(user.role), request.url));
    } catch (error) {
        // Never block the site over this: show the page as usual
        console.error("[proxy] Couldn't check the session:", error);
    }
    return NextResponse.next();
}

function isPortalPath(pathname: string): boolean {
    return /^\/(admin|helper)(\/|$)/.test(pathname);
}

export const config = {
    matcher: [
        // Every page except login and sign-up (so anyone can still switch accounts),
        // API routes, Next.js files and anything with a file extension (images, icons…)
        "/((?!login(?:/|$)|signup(?:/|$)|api/|_next/static|_next/image|.*\\..*).*)",
    ],
};
