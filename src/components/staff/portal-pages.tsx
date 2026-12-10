import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthPage } from "../login/auth-shared";
import LoginForm from "../login/login-form";
import { currentUser, requirePortal } from "../../lib/staff";
import { PORTAL_ROLE, type Portal } from "../../lib/roles";
import StaffShell, { StaffLoading } from "./staff-shell";

// The pieces each staff portal's route files are made of, so /admin and /helper match

// The portal's frame. Checks the role on the server first (inside Suspense, as
// Cache Components needs for reading the session per request).
export function PortalLayout({ portal, children }: { portal: Portal; children: React.ReactNode }) {
    return (
        <Suspense fallback={<StaffLoading/>}>
            <PortalGate portal={portal}>{children}</PortalGate>
        </Suspense>
    );
}

async function PortalGate({ portal, children }: { portal: Portal; children: React.ReactNode }) {
    const user = await requirePortal(portal);
    return (
        <StaffShell portal={portal} userName={user.name || user.email} customerAccount={user.customerAccount === true}>
            {children}
        </StaffShell>
    );
}

// The portal's login page: the shared login card, staff-only
export function PortalLogin({ portal }: { portal: Portal }) {
    return (
        <AuthPage>
            {/* LoginForm reads ?callbackURL=, and the check reads the session: both need Suspense */}
            <Suspense>
                <SkipIfSignedIn portal={portal}/>
                <LoginForm portal={portal}/>
            </Suspense>
        </AuthPage>
    );
}

// Already signed in with this portal's role: straight in
async function SkipIfSignedIn({ portal }: { portal: Portal }) {
    const user = await currentUser();
    if (user && !user.deactivatedAt && user.role === PORTAL_ROLE[portal]) redirect(`/${portal}`);
    return null;
}
