import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { canBook, homeFor, PORTAL_ROLE, type Portal } from "./roles";

type SessionUser = {
    id: string;
    name: string;
    email: string;
    role?: string | null;
    customerAccount?: boolean | null;
    deactivatedAt?: Date | string | null;
};

// The signed-in user, or null
export async function currentUser(): Promise<SessionUser | null> {
    const session = await auth.api.getSession({ headers: await headers() });
    return (session?.user as SessionUser | undefined) ?? null;
}

// For the staff portals' layouts: the signed-in user when they're an active member
// of this portal's role. Otherwise redirects: to the portal's login when signed out
// or deactivated, or to their own home when they have another role.
// The API checks the role again on every call; this only keeps the wrong UI away.
export async function requirePortal(portal: Portal): Promise<SessionUser> {
    const user = await currentUser();
    if (!user || user.deactivatedAt) redirect(`/${portal}/login`);
    if (user.role !== PORTAL_ROLE[portal]) redirect(homeFor(user.role));
    return user;
}

// For customer pages: sends admins, and helpers without a customer account, to their
// own portal. Helpers who signed up for a customer account are let through.
export async function keepStaffOut() {
    const user = await currentUser();
    if (user && !canBook(user)) redirect(homeFor(user.role));
}
