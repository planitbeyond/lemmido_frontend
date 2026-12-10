"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import { AuthCard, Field, logIn, postJson, safeCallback } from "./auth-shared";
import styles from "./auth.module.css";
import CodeInput from "./code-input";

// Sign up with the same fields as Cognito's hosted sign-up (username, email,
// password twice) plus the customer's full name, then the code Cognito emails, then straight in: the account is
// logged in with the password just chosen.
export default function SignupForm() {
    const router = useRouter();
    const callbackURL = safeCallback(useSearchParams().get("callbackURL"));
    const loginHref = `/login?callbackURL=${encodeURIComponent(callbackURL)}`;
    // Kept between the two steps: the code is confirmed for this username, and the
    // password logs the new account in
    const [account, setAccount] = useState<{ name: string; username: string; password: string; sentTo: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function finish(name: string, username: string, password: string) {
        const problem = await logIn(username, password);
        if (problem) {
            // The account exists and is confirmed; only the automatic log in failed
            router.replace(`${loginHref}&created=1`);
            return;
        }
        // The name typed here is what the dashboard and top bar show. Saved on our own
        // user too, so it doesn't depend on Cognito putting `name` in the ID token.
        await authClient.updateUser({ name }).catch(() => undefined);
        router.replace(callbackURL);
        router.refresh();
    }

    async function handleSignUp(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const name = String(data.get("name") ?? "").trim();
        const username = String(data.get("username") ?? "").trim();
        const email = String(data.get("email") ?? "").trim();
        const password = String(data.get("password") ?? "");
        if (password !== data.get("confirmPassword")) {
            setError("The passwords don't match.");
            return;
        }
        setError(null);
        setBusy(true);
        const result = await postJson<{ confirmed: boolean; sentTo: string; linked?: boolean }>("/api/signup", { name, username, email, password });
        if (result.error) {
            setError(result.error);
            setBusy(false);
            return;
        }
        // A helper's login: their customer account was added and they're signed in
        if (result.linked) {
            router.replace(callbackURL);
            router.refresh();
            return;
        }
        // A pool that confirms accounts by itself needs no code
        if (result.confirmed) return finish(name, username, password);
        setAccount({ name, username, password, sentTo: result.sentTo });
        setBusy(false);
    }

    async function handleConfirm(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!account) return;
        const code = String(new FormData(event.currentTarget).get("code") ?? "");
        setError(null);
        setNotice(null);
        setBusy(true);
        const result = await postJson("/api/signup/confirm", { username: account.username, code });
        if (result.error) {
            setError(result.error);
            setBusy(false);
            return;
        }
        await finish(account.name, account.username, account.password);
    }

    async function resend() {
        if (!account) return;
        setError(null);
        setNotice(null);
        const result = await postJson<{ sentTo: string | null }>("/api/signup/resend", { username: account.username });
        if (result.error) setError(result.error);
        else setNotice(`We've sent a new code to ${result.sentTo ?? account.sentTo}.`);
    }

    if (account) {
        return (
            <AuthCard title="Confirm Your Email" lead={`We've emailed a code to ${account.sentTo}. Enter it below to finish signing up.`}>
                <form className={styles.form} onSubmit={handleConfirm}>
                    <CodeInput label="Confirmation Code" name="code"/>
                    {notice && <p role="status" className={styles.notice}>{notice}</p>}
                    {error && <p role="alert" className={styles.error}>{error}</p>}
                    <button type="submit" className={styles.submit} disabled={busy}>
                        {busy ? "Confirming…" : "Confirm"}
                    </button>
                </form>
                <p className={styles.switch}>
                    Didn&apos;t get it?
                    <button type="button" className={styles.linkButton} onClick={resend}>Send a new code</button>
                </p>
            </AuthCard>
        );
    }

    return (
        <AuthCard title="Sign Up" lead="Create your account to book and track our services">
            <form className={styles.form} onSubmit={handleSignUp}>
                <Field label="Full Name" name="name" type="text" autoComplete="name" placeholder="Enter your full name"/>
                <Field label="Username" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Enter your username"/>
                <Field label="Email Address" name="email" type="email" autoComplete="email" placeholder="name@example.com"/>
                <Field label="Password" name="password" type="password" autoComplete="new-password" placeholder="Enter your password"/>
                <Field label="Confirm Password" name="confirmPassword" type="password" autoComplete="new-password" placeholder="Re-enter your password"/>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                <button type="submit" className={styles.submit} disabled={busy}>
                    {busy ? "Creating your account…" : "Sign Up"}
                </button>
            </form>
            <p className={styles.switch}>
                Already have an account?
                <Link href={loginHref}>Log in</Link>
            </p>
            <p className={styles.switch}>
                Lemmido helper? Sign up with your helper username, email and password to book as a customer too.
            </p>
        </AuthCard>
    );
}
