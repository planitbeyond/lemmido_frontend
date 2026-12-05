import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { auth } from "./lib/auth";

// Admins only use the admin dashboard, so every customer page sends them there.
// Customers and signed-out visitors aren't affected.
// This only steers admins: /admin's own check (requireAdmin) and the backend's
// role check are what keep everyone else out of the admin pages.
export async function proxy(request: NextRequest) {
    // Signed out: no session to look up, so no database query
    if (!getSessionCookie(request)) return NextResponse.next();

    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (session?.user.role === "admin") {
            return NextResponse.redirect(new URL("/admin", request.url));
        }
    } catch (error) {
        // Never block the site over this: show the page as usual
        console.error("[proxy] Couldn't check the session:", error);
    }
    return NextResponse.next();
}

export const config = {
    matcher: [
        // Every page except the admin pages, login and sign-up (so an admin can
        // still log in and out), API routes, Next.js files and anything with a
        // file extension (images, icons…)
        "/((?!admin|login|signup|api|_next/static|_next/image|.*\\..*).*)",
    ],
};
