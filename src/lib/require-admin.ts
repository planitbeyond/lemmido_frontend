import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

// Server only. The signed-in admin, or a redirect: to /login when signed out, home
// when signed in without the admin role. Every admin page has to call this itself,
// before it renders anything: a check in a layout doesn't stop the page under it
// from rendering, and doesn't run again when moving between admin pages.
// With cacheComponents, call it from a component inside <Suspense>.
// This only guards the pages; the backend checks the role on every /admin request.
export async function requireAdmin() {
    const session = await auth.api.getSession({ headers: await headers() });
    // callbackURL brings them back to the admin dashboard after logging in
    if (!session) redirect("/login?callbackURL=/admin");
    if (session.user.role !== "admin") redirect("/");
    return session.user;
}
