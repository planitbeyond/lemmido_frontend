"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCard, Field, PlainAuthCard, safeCallback, setNewPassword, startLogIn, type NewPasswordChallenge } from "./auth-shared";
import type { Portal } from "../../lib/roles";
import styles from "./auth.module.css";

const PORTAL_TEXT: Record<Portal, { title: string; lead: string }> = {
    admin: { title: "Admin Log In", lead: "Sign in to manage bookings, helpers and alerts" },
    helper: { title: "Helper Log In", lead: "Sign in to see your jobs" },
};

const HELPER_LOGIN_ERROR = "Incorrect details. Please contact admin.";

const NEW_PASSWORD_TEXT = {
    title: "Set Your Password",
    lead: "You signed in with a temporary password. Choose your own to finish logging in.",
};

// Email and password, checked by Cognito (the pool has email as a sign-in alias).
// With `portal` it's a staff login: only that role gets in, and there's no sign up.
// Someone signing in with the temporary password from an invite (a helper an admin
// added) is asked for their own password before going in.
// `embedded`: inside another page (the signed-out dashboard): no photo or logo, and
// signing in reloads that page, `callbackURL`, so it shows the signed-in view.
export default function LoginForm({ portal, embedded = false, callbackURL: given }: { portal?: Portal; embedded?: boolean; callbackURL?: string } = {}) {
    const router = useRouter();
    const params = useSearchParams();
    const fallback = portal ? `/${portal}` : "/";
    const asked = given ?? params.get("callbackURL");
    const Card = embedded ? PlainAuthCard : AuthCard;
    // A staff login only sends people on within its own portal
    const callbackURL = portal && !asked?.startsWith(fallback) ? fallback : safeCallback(asked ?? fallback);
    // Sent here by sign up when the account was made but the automatic log in failed
    const created = params.get("created") === "1";
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [challenge, setChallenge] = useState<NewPasswordChallenge | null>(null);
    // The email they typed, so a password manager saves the new password under it
    const [email, setEmail] = useState("");

    async function finish(outcome: Awaited<ReturnType<typeof startLogIn>>) {
        if ("error" in outcome) {
            setError(outcome.error);
            setBusy(false);
            return;
        }
        if ("challenge" in outcome) {
            setChallenge(outcome.challenge);
            setBusy(false);
            return;
        }
        if (embedded) {
            window.location.assign(callbackURL);
            return;
        }
        router.replace(callbackURL);
        router.refresh();
    }

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const typed = String(data.get("email") ?? "").trim();
        setEmail(typed);
        setError(null);
        setBusy(true);
        const outcome = await startLogIn(typed, String(data.get("password") ?? ""), portal);
        // Helpers can't sign up or fix their own account, so any failed sign-in sends them to an admin
        await finish(portal === "helper" && "error" in outcome ? { error: HELPER_LOGIN_ERROR } : outcome);
    }

    async function handleNewPassword(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!challenge) return;
        const data = new FormData(event.currentTarget);
        const password = String(data.get("newPassword") ?? "");
        if (password !== String(data.get("confirmPassword") ?? "")) {
            setError("The two passwords don't match.");
            return;
        }
        setError(null);
        setBusy(true);
        const outcome = await setNewPassword(challenge, password, portal);
        // The challenge only lasts a few minutes; after that they start again
        if ("error" in outcome && /too long/i.test(outcome.error)) setChallenge(null);
        await finish(outcome);
    }

    if (challenge) {
        return (
            <Card {...NEW_PASSWORD_TEXT}>
                <form className={styles.form} onSubmit={handleNewPassword}>
                    {/* Lets password managers save the new password under their email */}
                    <input type="hidden" name="email" autoComplete="username" value={email}/>
                    <Field label="New password" name="newPassword" type="password" autoComplete="new-password" placeholder="Choose a password" autoFocus/>
                    <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" placeholder="Type it again"/>
                    {error && <p role="alert" className={styles.error}>{error}</p>}
                    <button type="submit" className={styles.submit} disabled={busy}>
                        {busy ? "Saving…" : "Set Password and Log In"}
                    </button>
                </form>
            </Card>
        );
    }

    return (
        <Card {...(portal ? PORTAL_TEXT[portal] : embedded ? { title: "Sign in", lead: "" } : { title: "Log In", lead: "Enter your email and password below" })}>
            <form className={styles.form} onSubmit={handleSubmit}>
                {created && <p role="status" className={styles.notice}>Your account is ready. Please log in.</p>}
                <Field label="Email Address" name="email" type="email" autoComplete="username" placeholder="name@example.com"/>
                <Field label="Password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password"/>
                <Link
                    href={`/forgot-password?${new URLSearchParams({ ...(portal ? { portal } : {}), callbackURL })}`}
                    className={`${styles.linkButton} ${styles.forgot}`}
                >
                    Forgot your password?
                </Link>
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
        </Card>
    );
}
