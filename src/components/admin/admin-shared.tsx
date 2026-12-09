"use client";

// What both admin pages use: loading data, formatting, the shell (sidebar, top
// bar, alert bell) and the small action controls.

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import { adminFetch, AdminApiError, type Helper } from "../../lib/admin-api";
import {
    BellIcon,
    CalendarIcon,
    ClockIcon,
    GridIcon,
    LogoutIcon,
    PersonIcon,
    WalletIcon,
} from "../dashboard/dashboard-icons";
import base from "../dashboard/dashboard.module.css";
import styles from "./admin.module.css";

// ---------- Loading data ----------

// GET /admin{path}, again whenever reload() is called and every `pollMs`.
// The last data stays on screen while it reloads, and if a reload fails.
export function useAdminData<T>(path: string | null, pollMs?: number) {
    const [loaded, setLoaded] = useState<{ path: string; data?: T; error?: string } | null>(null);
    const [version, setVersion] = useState(0);

    useEffect(() => {
        if (!path) return;
        const controller = new AbortController();
        const load = () =>
            adminFetch<T>(path, { signal: controller.signal })
                .then((data) => setLoaded({ path, data }))
                .catch((error: Error) => {
                    if (error.name === "AbortError") return;
                    setLoaded((last) => ({ path, data: last?.path === path ? last.data : undefined, error: error.message }));
                });
        void load();
        const timer = pollMs ? setInterval(load, pollMs) : undefined;
        return () => {
            controller.abort();
            clearInterval(timer);
        };
    }, [path, pollMs, version]);

    const reload = useCallback(() => setVersion((v) => v + 1), []);
    // Never another path's data
    const current = loaded && loaded.path === path ? loaded : null;
    return { data: current?.data, error: current?.error, reload };
}

// ---------- Actions ----------

export type Notice = { tone: "ok" | "bad"; text: string };

// Runs an admin action and reports how it went. The page reloads either way: a
// refusal usually means what's on screen is out of date.
export function useAdminAction(reload: () => void) {
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);

    const run = useCallback(
        async (path: string, success: string, body?: unknown): Promise<AdminApiError | null> => {
            setBusy(true);
            setNotice(null);
            try {
                await adminFetch(path, { method: "POST", body });
                setNotice({ tone: "ok", text: success });
                return null;
            } catch (error) {
                const failure =
                    error instanceof AdminApiError ? error : new AdminApiError(0, "UNKNOWN", (error as Error).message);
                setNotice({ tone: "bad", text: failure.message });
                return failure;
            } finally {
                setBusy(false);
                reload();
            }
        },
        [reload],
    );

    return { busy, notice, run };
}

export function NoticeBar({ notice }: { notice: Notice | null }) {
    if (!notice) return null;
    return (
        <p
            className={`${styles.notice} ${notice.tone === "ok" ? styles.noticeOk : styles.noticeBad}`}
            role={notice.tone === "ok" ? "status" : "alert"}
        >
            {notice.text}
        </p>
    );
}

// A button that asks "are you sure?" in place before doing something that can't be undone
export function ConfirmButton({
    label,
    question,
    busy,
    onConfirm,
}: {
    label: string;
    question: string;
    busy: boolean;
    onConfirm: () => void;
}) {
    const [asking, setAsking] = useState(false);
    if (!asking) {
        return (
            <button type="button" className={base.btnSmall} onClick={() => setAsking(true)} disabled={busy}>
                {label}
            </button>
        );
    }
    return (
        <span className={styles.confirm}>
            <span>{question}</span>
            <button
                type="button"
                className={base.btnSmall}
                disabled={busy}
                onClick={() => {
                    setAsking(false);
                    onConfirm();
                }}
            >
                Yes
            </button>
            <button type="button" className={base.btnSmall} onClick={() => setAsking(false)}>No</button>
        </span>
    );
}

// A required reason and a button, for deny and cancel. The customer sees the reason.
export function ReasonForm({
    label,
    submit,
    busy,
    onSubmit,
}: {
    label: string;
    submit: string;
    busy: boolean;
    onSubmit: (reason: string) => void;
}) {
    const [reason, setReason] = useState("");
    return (
        <form
            className={styles.form}
            onSubmit={(e) => {
                e.preventDefault();
                if (reason.trim()) onSubmit(reason.trim());
            }}
        >
            <label className={styles.field}>
                <span>{label} (the customer sees this)</span>
                <textarea rows={2} required value={reason} onChange={(e) => setReason(e.target.value)}/>
            </label>
            <button type="submit" className={base.btnOutline} disabled={busy || !reason.trim()}>{submit}</button>
        </form>
    );
}

// The helpers free for a booking. `refresh` changes to load the list again.
export function HelperSelect({
    bookingId,
    value,
    onChange,
    excludeId,
    refresh,
}: {
    bookingId: string;
    value: string;
    onChange: (helperId: string) => void;
    // The helper already on the booking, who can't be picked again
    excludeId?: string;
    refresh?: number;
}) {
    const { data, error, reload } = useAdminData<{ helpers: Helper[] }>(
        `/bookings/${encodeURIComponent(bookingId)}/available-helpers`,
    );
    useEffect(() => {
        if (refresh) reload();
    }, [refresh, reload]);

    const helpers = (data?.helpers ?? []).filter((h) => h.id !== excludeId);
    // A helper who is no longer free can't stay picked
    const selected = helpers.some((h) => h.id === value) ? value : "";

    return (
        <label className={styles.field}>
            <span>Available helpers</span>
            <select required value={selected} onChange={(e) => onChange(e.target.value)} disabled={!data}>
                <option value="">
                    {!data ? (error ? "Couldn't load helpers" : "Loading helpers…") : helpers.length ? "Pick a helper" : "No helper is free"}
                </option>
                {helpers.map((h) => <option key={h.id} value={h.id}>{h.name || h.id}</option>)}
            </select>
            {error && <small className={base.error}>{error}</small>}
        </label>
    );
}

// ---------- Formatting ----------

export type Tone = "red" | "amber" | "green" | "grey";

export function statusOf(approvalStatus: string, jobStatus?: string): { label: string; tone: Tone } {
    switch (approvalStatus) {
        case "awaiting_payment":
            return { label: "Awaiting payment", tone: "amber" };
        case "pending_approval":
            return { label: "Needs approval", tone: "red" };
        case "quoted":
            return { label: "Quote sent", tone: "amber" };
        case "accepted":
            return { label: "Quote accepted", tone: "amber" };
        case "confirmed":
            if (jobStatus === "completed") return { label: "Completed", tone: "grey" };
            if (jobStatus === "running_over") return { label: "Running over", tone: "red" };
            if (jobStatus === "in_progress") return { label: "In progress", tone: "green" };
            return { label: "Confirmed", tone: "green" };
        case "denied":
            return { label: "Denied", tone: "grey" };
        case "declined":
            return { label: "Declined", tone: "grey" };
        case "expired":
            return { label: "Expired", tone: "grey" };
        case "cancelled":
            return { label: "Cancelled", tone: "grey" };
        default:
            return { label: approvalStatus, tone: "grey" };
    }
}

export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
    return <span className={`${base.pill} ${base[tone]}`}>{children}</span>;
}

const SERVICES: Record<string, { title: string; image: string }> = {
    driver: { title: "Driver Service", image: "/landing/service-driver.jpg" },
    companion: { title: "Companion", image: "/landing/service-companion.jpg" },
    tour_package: { title: "Guided Tour", image: "/landing/service-tour.jpg" },
    staycation: { title: "Staycation", image: "/landing/cta-houseboat.jpg" },
    property: { title: "Property Care", image: "/landing/service-property.jpg" },
};

export function serviceTitle(type: string | null) {
    return (type && SERVICES[type]?.title) || type || "Service";
}

export function serviceImage(type: string | null) {
    return (type && SERVICES[type]?.image) || "/landing/service-companion.jpg";
}

export function formatMoney(amount: number | null, currency: string) {
    if (amount === null) return "Not quoted";
    // Whole amounts without paise, others with both digits: ₹1,500 and ₹1,500.50
    const digits = amount % 100 === 0 ? 0 : 2;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(amount / 100);
}

// India time, where every job happens: "06:00 AM Sun, 08 Sep 2027"
export function formatWhen(iso: string) {
    const d = new Date(iso);
    const time = d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
    const day = d.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "2-digit", month: "short", year: "numeric" });
    return `${time} ${day.replace(/^(\w+) /, "$1, ")}`;
}

export function bookingHref(bookingId: string) {
    return `/admin/bookings/${encodeURIComponent(bookingId)}`;
}

// ---------- Shell ----------

const NAV = [
    { href: "/admin#top", label: "Dashboard", Icon: GridIcon },
    { href: "/admin#alerts", label: "Alerts", Icon: BellIcon },
    { href: "/admin#to-approve", label: "To be approved", Icon: ClockIcon },
    { href: "/admin#approved", label: "Approved bookings", Icon: CalendarIcon },
    { href: "/admin#extra-bills", label: "Extra bills", Icon: WalletIcon },
    { href: "/admin#awaiting", label: "Awaiting customer", Icon: PersonIcon },
];

export function AdminShell({
    alertCount,
    search,
    children,
}: {
    // Undefined until the alerts have loaded
    alertCount: number | undefined;
    // The top bar's left side
    search?: React.ReactNode;
    children: React.ReactNode;
}) {
    const router = useRouter();
    const signOut = () => authClient.signOut({ fetchOptions: { onSuccess: () => router.push("/") } });
    const bellLabel = alertCount ? `${alertCount} open alert${alertCount === 1 ? "" : "s"}` : "No open alerts";

    return (
        <div className={base.app} id="top">
            <nav className={base.sidebar} aria-label="Admin">
                {/* Admins are sent away from the customer pages, so the logo stays in admin */}
                <Link href="/admin" className={base.logo} aria-label="Admin dashboard">
                    <Image src="/landing/logo-mark.svg" alt="" width={36} height={33}/>
                </Link>
                <ul className={base.navList}>
                    {NAV.map(({ href, label, Icon }) => (
                        <li key={href}>
                            <Link href={href} className={base.navItem} aria-label={label} title={label}>
                                <Icon size={18}/>
                            </Link>
                        </li>
                    ))}
                </ul>
                <button type="button" className={base.navItem} onClick={signOut} aria-label="Sign out" title="Sign out">
                    <LogoutIcon size={18}/>
                </button>
            </nav>

            <div className={base.main}>
                <header className={base.topbar}>
                    {search}
                    <Link href="/admin#alerts" className={base.bell} aria-label={bellLabel} title={bellLabel}>
                        <BellIcon size={18}/>
                        {Boolean(alertCount) && <span className={styles.badge}>{alertCount}</span>}
                    </Link>
                </header>
                {children}
            </div>
        </div>
    );
}
