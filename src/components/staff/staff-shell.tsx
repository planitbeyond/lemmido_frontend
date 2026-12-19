"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import type { Portal } from "../../lib/roles";
import { HelperLocationProvider, LocationBanner } from "./helper-location";
import styles from "./staff.module.css";

const NAV: Record<Portal, { href: string; label: string }[]> = {
    admin: [{ href: "/admin", label: "Bookings" }, { href: "/admin/helpers", label: "Helpers" }],
    helper: [{ href: "/helper", label: "Dashboard" }, { href: "/helper/jobs", label: "My jobs" }],
};

// Helpers who also signed up as customers get a way out to the customer site. The
// portal never offers signing up: a helper does that on the customer site themselves.
const CUSTOMER_LINKS = [{ href: "/", label: "Book a service" }, { href: "/dashboard", label: "My bookings" }];

const PORTAL_NAME: Record<Portal, string> = { admin: "Admin", helper: "Helper" };

// The staff portals' frame: their own top bar instead of the customer site's header.
// The bar holds the logo, the portal's tabs and an account button; the account menu
// (change password, sign out, and for helpers who book too, the customer site) drops
// down from it.
export default function StaffShell({
    portal,
    userName,
    customerAccount,
    children,
}: {
    portal: Portal;
    userName: string;
    customerAccount: boolean;
    children: React.ReactNode;
}) {
    const customerLinks = portal === "helper" && customerAccount ? CUSTOMER_LINKS : [];
    const router = useRouter();
    const pathname = usePathname();
    const signOut = () =>
        authClient.signOut({ fetchOptions: { onSuccess: () => router.replace(`/${portal}/login`) } });

    const frame = (
        <div className={styles.app}>
            <header className={styles.topbar}>
                <Link href={`/${portal}`} className={styles.brand}>
                    <Image src="/landing/logo-mark.png" alt="" width={35} height={26}/>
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
                <AccountMenu
                    userName={userName}
                    role={PORTAL_NAME[portal]}
                    customerLinks={customerLinks}
                    pathname={pathname}
                    onSignOut={signOut}
                />
            </header>
            {portal === "helper" && <LocationBanner/>}
            <main className={styles.main}>{children}</main>
        </div>
    );
    // Helpers share their location from every page of the portal while a job needs it
    return portal === "helper" ? <HelperLocationProvider>{frame}</HelperLocationProvider> : frame;
}

function initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

// The account button (initials, name, ▾) and its drop-down. Closes on a click outside,
// Escape, or moving to another page.
function AccountMenu({
    userName,
    role,
    customerLinks,
    pathname,
    onSignOut,
}: {
    userName: string;
    role: string;
    customerLinks: { href: string; label: string }[];
    pathname: string;
    onSignOut: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [openedOn, setOpenedOn] = useState(pathname);
    const ref = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    // Another page: start closed
    if (open && openedOn !== pathname) {
        setOpen(false);
        setOpenedOn(pathname);
    }

    useEffect(() => {
        if (!open) return;
        const onPointer = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
                buttonRef.current?.focus();
            }
        };
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointer);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    return (
        <div className={styles.account} ref={ref}>
            <button
                ref={buttonRef}
                type="button"
                className={styles.accountButton}
                aria-expanded={open}
                aria-controls="account-menu"
                onClick={() => {
                    setOpen((o) => !o);
                    setOpenedOn(pathname);
                }}
            >
                <span className={styles.accountAvatar} aria-hidden="true">{initials(userName)}</span>
                <span className={styles.accountName}>{userName}</span>
                <svg className={styles.chevron} width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
            </button>
            {open && (
                <div id="account-menu" className={styles.accountMenu}>
                    <div className={styles.accountHead}>
                        <span className={styles.accountAvatarLarge} aria-hidden="true">{initials(userName)}</span>
                        <div>
                            <strong>{userName}</strong>
                            <span>{role}</span>
                        </div>
                    </div>
                    <ul>
                        <li>
                            <Link href="/change-password" className={styles.menuItem} onClick={() => setOpen(false)}>
                                <MenuIcon d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"/>
                                Change password
                            </Link>
                        </li>
                    </ul>
                    {customerLinks.length > 0 && (
                        <>
                            <p className={styles.menuLabel}>Customer site</p>
                            <ul>
                                {customerLinks.map((item) => (
                                    <li key={item.href}>
                                        <Link href={item.href} className={styles.menuItem} onClick={() => setOpen(false)}>
                                            <MenuIcon d={item.href === "/" ? "M12 5v14M5 12h14" : "M5 4h14v16H5zM9 8h6M9 12h6M9 16h4"}/>
                                            {item.label}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                    <ul className={styles.menuFoot}>
                        <li>
                            <button type="button" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={onSignOut}>
                                <MenuIcon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>
                                Sign out
                            </button>
                        </li>
                    </ul>
                </div>
            )}
        </div>
    );
}

function MenuIcon({ d }: { d: string }) {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d}/>
        </svg>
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
