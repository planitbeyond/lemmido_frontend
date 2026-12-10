"use client";

import Image from "next/image";
import Link from "next/link";
import { authClient } from "../../lib/auth-client";
import type { Portal } from "../../lib/roles";
import styles from "./auth.module.css";

// The page behind the log in and sign up cards: the logo's ring and arrow, in the
// brand purple, on the booking pages' grey
export function AuthPage({ children }: { children: React.ReactNode }) {
    return (
        <main className={styles.page}>
            <svg className={styles.decor} viewBox="0 0 440 1000" aria-hidden="true">
                <path d="M432 48 L88 198 L400 412 Z" className={styles.decorArrow}/>
                <circle cx="0" cy="650" r="305" className={styles.decorRing}/>
            </svg>
            {children}
        </main>
    );
}

// The card: the photo on the left, `children` (logo, heading, form) on the right
export function AuthCard({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
    return (
        <div className={styles.card}>
            <div className={styles.photo}>
                <Image src="/login/couple.jpg" alt="" fill sizes="(max-width: 760px) 0px, 300px" priority/>
            </div>
            <div className={styles.panel}>
                <Link href="/" aria-label="Lemmido home" className={styles.logo}>
                    <Image src="/landing/logo.svg" alt="Lemmido" width={132} height={28} unoptimized priority/>
                </Link>
                <h1 className={styles.title}>{title}</h1>
                <p className={styles.lead}>{lead}</p>
                {children}
            </div>
        </div>
    );
}

// Only a path on this site, so the pages can't be used to send people elsewhere
export function safeCallback(value: string | null) {
    return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

// Cognito wants a new password before letting them in: they signed in with the
// temporary one from an invite. Answered with setNewPassword.
export type NewPasswordChallenge = { session: string; username: string };

type LogInOutcome = { error: string } | { challenge: NewPasswordChallenge } | { ok: true };

// After /api/login or /api/login/new-password: the session cookie is set, or what to show
async function readLogIn(res: Response): Promise<LogInOutcome> {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: body.error ?? "Couldn't log you in. Please try again." };
    if (body.challenge === "NEW_PASSWORD_REQUIRED") return { challenge: { session: body.session, username: body.username } };
    await authClient.getSession({ query: { disableCookieCache: true } });
    return { ok: true };
}

async function postLogIn(path: string, body: unknown): Promise<LogInOutcome> {
    try {
        const res = await fetch(path, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        return await readLogIn(res);
    } catch {
        return { error: "Couldn't reach the server. Check your connection and try again." };
    }
}

// Logs in through /api/login: signed in, a new password to set first, or the error.
// With `portal`, only that staff portal's role may log in.
export function startLogIn(email: string, password: string, portal?: Portal) {
    // `username` is Cognito's name for it; the pool takes the email as an alias
    return postLogIn("/api/login", { username: email, password, portal });
}

// The second step of startLogIn's challenge: their own password replaces the temporary one
export function setNewPassword(challenge: NewPasswordChallenge, newPassword: string, portal?: Portal) {
    return postLogIn("/api/login/new-password", { ...challenge, newPassword, portal });
}

// Logs in through /api/login. Null on success (the session cookie is set and
// picked up), else the message to show.
export async function logIn(email: string, password: string, portal?: Portal): Promise<string | null> {
    const outcome = await startLogIn(email, password, portal);
    if ("error" in outcome) return outcome.error;
    if ("challenge" in outcome) return "Please log in on the log in page to set your new password.";
    return null;
}

// POSTs JSON to one of our API routes: the parsed body, or { error } to show
export async function postJson<T>(path: string, body: unknown): Promise<T & { error?: string }> {
    try {
        const res = await fetch(path, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return { ...data, error: data.error ?? `Something went wrong (HTTP ${res.status}). Please try again.` };
        return data;
    } catch {
        return { error: "Couldn't reach the server. Check your connection and try again." } as T & { error: string };
    }
}

// Opens one of Cognito's hosted pages (e.g. /forgotPassword) with the same query as
// its sign-in: better-auth sets the state cookie and handles the callback, so the
// customer comes back signed in
export async function openHostedPage(pathname: string, callbackURL: string) {
    const { data } = await authClient.signIn.social({ provider: "cognito", callbackURL, disableRedirect: true });
    if (!data?.url) return;
    const url = new URL(data.url);
    url.pathname = pathname;
    window.location.href = url.toString();
}

export function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label className={styles.field}>
            <span>{label}<span className={styles.req}>*</span></span>
            <input className={styles.input} required {...input}/>
        </label>
    );
}
