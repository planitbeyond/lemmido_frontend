"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import { homeFor } from "../../lib/roles";
import { User } from "./icons";
import styles from "./landing.module.css";

// better-auth redirects to /?error=<code> when the Cognito callback fails.
// The state codes mean the sign-in cookie was lost or too old.
const SESSION_EXPIRED = ["state_mismatch", "state_invalid", "state_not_found"];

// "Anu Thomas" → "AT", for the avatar
function initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

// The account button in the top bar, opening a menu: profile and sign out when
// signed in, sign in and sign up when not
export default function AccountMenu() {
    const { data: session, isPending } = authClient.useSession();
    const error = useSearchParams().get("error");
    const [open, setOpen] = useState(false);
    const menuId = useId();
    const rootRef = useRef<HTMLDivElement>(null);

    // Closes on a click outside the menu, or Escape
    useEffect(() => {
        if (!open) return;
        function onPointerDown(event: PointerEvent) {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        }
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") setOpen(false);
        }
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);

    const user = session?.user as
        | { name?: string | null; email?: string | null; phoneNumber?: string | null; role?: string | null; customerAccount?: boolean | null }
        | undefined;
    const name = user?.name || user?.email || "My account";
    // Staff go to their own portal, never the customer dashboard
    const home = homeFor(user?.role);
    const homeLabel = user?.role === "admin" ? "Admin portal" : user?.role === "employee" ? "Helper dashboard" : "My dashboard";

    return (
        <div ref={rootRef} className={styles.account}>
            <button
                type="button"
                className={styles.accountButton}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={menuId}
                disabled={isPending}
                onClick={() => setOpen((o) => !o)}
            >
                <span className={styles.userIcon}>
                    {user?.name ? <span className={styles.initials}>{initials(user.name)}</span> : <User size={14}/>}
                </span>
                {isPending ? "Loading…" : session ? name : "Account"}
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={open ? styles.chevronUp : undefined}>
                    <path d="M1.5 3.5 5 7l3.5-3.5" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                </svg>
            </button>
            {error && !session && (
                <span role="alert" className={styles.accountError}>
                    {SESSION_EXPIRED.includes(error) ? "Your session expired. Please sign in again." : "Sign in failed. Please try again."}
                </span>
            )}

            {open && (
                <div id={menuId} role="menu" className={styles.accountMenu}>
                    {session ? (
                        <>
                            <Link href={home} role="menuitem" className={styles.profile} onClick={() => setOpen(false)}>
                                <span className={styles.profileAvatar}>{user?.name ? initials(user.name) : <User size={18}/>}</span>
                                <div>
                                    <strong>{name}</strong>
                                    {user?.email && <span>{user.email}</span>}
                                    {user?.phoneNumber && <span>{user.phoneNumber}</span>}
                                </div>
                            </Link>
                            <Link href={home} role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>
                                {homeLabel}
                            </Link>
                            {/* Helpers who signed up for a customer account can also book */}
                            {user?.role === "employee" && user.customerAccount === true && (
                                <Link href="/dashboard" role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>
                                    My bookings
                                </Link>
                            )}
                            {/* Only tidies the menu: /admin and its API check the role themselves */}
                            {session.user.role === "admin" && (
                                <Link href="/admin" role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>
                                    Admin dashboard
                                </Link>
                            )}
                            <button
                                type="button"
                                role="menuitem"
                                className={styles.menuItem}
                                onClick={() => {
                                    setOpen(false);
                                    authClient.signOut();
                                }}
                            >
                                Sign out
                            </button>
                        </>
                    ) : (
                        <>
                            <Link href="/login" role="menuitem" className={`${styles.menuItem} ${styles.menuPrimary}`} onClick={() => setOpen(false)}>
                                Sign in
                            </Link>
                            <Link href="/signup" role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>
                                Create an account
                            </Link>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
