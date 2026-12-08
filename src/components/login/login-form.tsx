"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCard, Field, logIn, openHostedPage, safeCallback } from "./auth-shared";
import type { Portal } from "../../lib/roles";
import styles from "./auth.module.css";

const PORTAL_TEXT: Record<Portal, { title: string; lead: string }> = {
    admin: { title: "Admin Log In", lead: "Sign in to manage bookings, helpers and alerts" },
    helper: { title: "Helper Log In", lead: "Sign in to see your jobs" },
};

// Username (or email) and password, checked by Cognito. An email works when the
// user pool allows it as a sign-in alias.
// With `portal` it's a staff login: only that role gets in, and there's no sign up.
export default function LoginForm({ portal }: { portal?: Portal } = {}) {
    const router = useRouter();
    const params = useSearchParams();
    const fallback = portal ? `/${portal}` : "/";
    const asked = params.get("callbackURL");
    // A staff login only sends people on within its own portal
    const callbackURL = portal && !asked?.startsWith(fallback) ? fallback : safeCallback(asked ?? fallback);
    // Sent here by sign up when the account was made but the automatic log in failed
    const created = params.get("created") === "1";
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(null);
        setBusy(true);
        const problem = await logIn(String(data.get("username") ?? "").trim(), String(data.get("password") ?? ""), portal);
        if (problem) {
            setError(problem);
            setBusy(false);
            return;
        }
        router.replace(callbackURL);
        router.refresh();
    }

    return (
        <AuthCard {...(portal ? PORTAL_TEXT[portal] : { title: "Log In", lead: "Enter your username or email and password below" })}>
            <form className={styles.form} onSubmit={handleSubmit}>
                {created && <p role="status" className={styles.notice}>Your account is ready. Please log in.</p>}
                <Field label="Username or Email" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Enter your username or email"/>
                <Field label="Password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password"/>
                <button type="button" className={`${styles.linkButton} ${styles.forgot}`} onClick={() => openHostedPage("/forgotPassword", callbackURL)}>
                    Forgot your password?
                </button>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                <button type="submit" className={styles.submit} disabled={busy}>
                    {busy ? "Logging in…" : "Log In"}
                </button>
            </form>
            {!portal && (
                <p className={styles.switch}>
                    Don&apos;t have an account?
                    <Link href={`/signup?callbackURL=${encodeURIComponent(callbackURL)}`}>Sign up</Link>
                </p>
            )}
        </AuthCard>
    );
}
