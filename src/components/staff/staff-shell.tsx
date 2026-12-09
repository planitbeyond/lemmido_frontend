"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import type { Portal } from "../../lib/roles";
import styles from "./staff.module.css";

const NAV: Record<Portal, { href: string; label: string }[]> = {
    admin: [{ href: "/admin", label: "Bookings" }, { href: "/admin/helpers", label: "Helpers" }],
    helper: [{ href: "/helper", label: "Dashboard" }, { href: "/helper/jobs", label: "My jobs" }],
};

const PORTAL_NAME: Record<Portal, string> = { admin: "Admin", helper: "Helper" };

// The staff portals' frame: their own top bar with nothing from the customer site
// (no site header, account menu, booking links or customer dashboard)
export default function StaffShell({ portal, userName, children }: { portal: Portal; userName: string; children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const signOut = () =>
        authClient.signOut({ fetchOptions: { onSuccess: () => router.replace(`/${portal}/login`) } });

    return (
        <div className={styles.app}>
            <header className={styles.topbar}>
                <Link href={`/${portal}`} className={styles.brand}>
                    <Image src="/landing/logo-mark.svg" alt="" width={28} height={26}/>
                    <span>Lemmido <strong>{PORTAL_NAME[portal]}</strong></span>
                </Link>
                <nav className={styles.nav} aria-label={`${PORTAL_NAME[portal]} navigation`}>
                    {NAV[portal].map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={styles.navItem}
                            aria-current={isCurrent(pathname, item.href, portal) ? "page" : undefined}
                        >
                            {item.label}
                        </Link>
                    ))}
                </nav>
                <div className={styles.user}>
                    <span className={styles.userName}>{userName}</span>
                    <button type="button" className={styles.ghostButton} onClick={signOut}>Sign out</button>
                </div>
            </header>
            <main className={styles.main}>{children}</main>
        </div>
    );
}

// The portal's home only matches itself; other sections also match the pages under them
function isCurrent(pathname: string, href: string, portal: Portal) {
    if (href === `/${portal}`) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
}

export function StaffLoading() {
    return <p className={styles.loading}>Loading…</p>;
}
