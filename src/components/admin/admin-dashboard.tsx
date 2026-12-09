"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { AdminAlert, BookingDetail, BookingRow, DashboardData, ExtraBill } from "../../lib/admin-api";
import { CalendarIcon, SearchIcon } from "../dashboard/dashboard-icons";
import base from "../dashboard/dashboard.module.css";
import styles from "./admin.module.css";
import {
    AdminShell,
    bookingHref,
    ConfirmButton,
    formatMoney,
    formatWhen,
    HelperSelect,
    NoticeBar,
    Pill,
    ReasonForm,
    serviceImage,
    serviceTitle,
    statusOf,
    useAdminAction,
    useAdminData,
} from "./admin-shared";

// How often open alerts are checked (datamodel.md: every 30 seconds)
const ALERT_POLL_MS = 30 * 1000;
// Bookings change without the admin (customers, the deadline job)
const DASHBOARD_POLL_MS = 60 * 1000;
// Bookings shown per list before "View more"
const PAGE_SIZE = 5;

const ALERT_KINDS: Record<AdminAlert["kind"], string> = {
    next_at_risk: "Next appointment at risk",
    running_over: "Running over",
    break_due: "Break due",
};

function matches(query: string, ...values: (string | null)[]) {
    return !query || values.filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase());
}

function matchesRow(query: string, b: BookingRow) {
    return matches(query, b.bookingId, serviceTitle(b.serviceType), b.destination, b.customerName, b.customerPhone, b.helperName,
        statusOf(b.approvalStatus, b.jobStatus).label);
}

function Row({ booking, action }: { booking: BookingRow; action: string }) {
    const status = statusOf(booking.approvalStatus, booking.jobStatus);
    return (
        <li className={base.row}>
            <span className={base.rowImage}>
                <Image src={serviceImage(booking.serviceType)} alt="" fill sizes="104px"/>
            </span>
            <div className={base.rowMain}>
                <h3 className={base.rowTitle}>
                    {serviceTitle(booking.serviceType)} <Pill tone={status.tone}>{status.label}</Pill>
                </h3>
                <span className={base.rowFor}>
                    {booking.customerName || "Unnamed customer"}
                    {booking.customerPhone ? ` · ${booking.customerPhone}` : ""}
                </span>
                <span className={base.rowFor}>
                    {booking.destination} · {booking.helperName ? `Helper: ${booking.helperName}` : "No helper assigned"}
                </span>
                <span className={base.rowWhen}><CalendarIcon size={14}/> {formatWhen(booking.dateTime)}</span>
            </div>
            <div className={base.rowSide}>
                <strong>{formatMoney(booking.quoteAmount, booking.currency)}</strong>
                <Link href={bookingHref(booking.bookingId)} className={base.btnSmall}>{action}</Link>
            </div>
        </li>
    );
}

function BookingSection({
    id,
    title,
    rows,
    query,
    empty,
    action = "View",
}: {
    id: string;
    title: string;
    // Undefined while loading
    rows: BookingRow[] | undefined;
    query: string;
    empty: string;
    action?: string;
}) {
    const [shown, setShown] = useState(PAGE_SIZE);
    const found = (rows ?? []).filter((b) => matchesRow(query, b));
    return (
        <section className={base.card} id={id} aria-labelledby={`${id}-heading`}>
            <div className={base.cardHead}>
                <h2 id={`${id}-heading`} className={base.cardTitle}>{title}</h2>
                {rows && <span className={base.count}>{found.length}</span>}
            </div>
            {!rows && <p className={base.muted}>Loading…</p>}
            {rows && found.length === 0 && <p className={base.muted}>{query ? "Nothing matches your search." : empty}</p>}
            {found.length > 0 && (
                <ul className={base.rows}>
                    {found.slice(0, shown).map((b) => <Row key={b.bookingId} booking={b} action={action}/>)}
                </ul>
            )}
            {found.length > PAGE_SIZE && (
                <button type="button" className={base.moreBtn} onClick={() => setShown(shown < found.length ? shown + PAGE_SIZE : PAGE_SIZE)}>
                    {shown < found.length ? `View more (${found.length - shown})` : "Show less"}
                </button>
            )}
        </section>
    );
}

// Picks another helper for an alert's next appointment
function NextHelperForm({
    path,
    bookingId,
    busy,
    run,
}: {
    path: string;
    bookingId: string;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    const [helperId, setHelperId] = useState("");
    const [refresh, setRefresh] = useState(0);
    // The alert doesn't say who is on the next appointment, so it's looked up
    const next = useAdminData<BookingDetail>(`/bookings/${encodeURIComponent(bookingId)}`);

    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!helperId) return;
                const failure = await run(`${path}/change-helper`, "Helper changed for the next appointment.", { helper_id: helperId });
                if (failure) setRefresh((n) => n + 1);
            }}
        >
            <HelperSelect bookingId={bookingId} value={helperId} onChange={setHelperId} excludeId={next.data?.helper?.id} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !helperId}>Assign helper</button>
        </form>
    );
}

function AlertItem({
    alert,
    busy,
    run,
}: {
    alert: AdminAlert;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    // Which of the next appointment's two forms is open
    const [open, setOpen] = useState<"helper" | "cancel" | null>(null);
    const path = `/alerts/${encodeURIComponent(alert.alertId)}`;
    const next = alert.nextBooking;

    return (
        <li className={`${styles.alert} ${next ? styles.urgent : ""}`}>
            <h3 className={base.rowTitle}>
                {ALERT_KINDS[alert.kind] ?? alert.kind}
                {next && <Pill tone="red">Urgent</Pill>}
            </h3>
            <p>{alert.message}</p>
            <p className={base.muted}>
                <Link href={bookingHref(alert.booking.bookingId)} className={styles.link}>
                    {alert.booking.bookingId}
                </Link>
                {" · "}{alert.booking.customerName || "Unnamed customer"} · {alert.booking.destination} · Raised {formatWhen(alert.createdAt)}
            </p>
            {next && (
                <p className={base.muted}>
                    Next appointment:{" "}
                    <Link href={bookingHref(next.bookingId)} className={styles.link}>{next.bookingId}</Link>
                    {" · "}{next.destination} · {formatWhen(next.dateTime)}
                </p>
            )}
            <div className={styles.actions}>
                {next && (
                    <>
                        <button type="button" className={base.btnSmall} aria-expanded={open === "helper"} onClick={() => setOpen(open === "helper" ? null : "helper")}>
                            Change helper
                        </button>
                        <button type="button" className={base.btnSmall} aria-expanded={open === "cancel"} onClick={() => setOpen(open === "cancel" ? null : "cancel")}>
                            Cancel appointment
                        </button>
                    </>
                )}
                <ConfirmButton
                    label="Dismiss"
                    question="Dismiss this alert?"
                    busy={busy}
                    onConfirm={() => void run(`${path}/dismiss`, "Alert dismissed.")}
                />
            </div>
            {next && open === "helper" && <NextHelperForm path={path} bookingId={next.bookingId} busy={busy} run={run}/>}
            {next && open === "cancel" && (
                <ReasonForm
                    label="Cancellation reason"
                    submit="Cancel the next appointment"
                    busy={busy}
                    onSubmit={(reason) =>
                        void run(`${path}/cancel-appointment`, "Next appointment cancelled.", { cancellation_reason: reason })
                    }
                />
            )}
        </li>
    );
}

function ExtraBills({
    bills,
    query,
    busy,
    run,
}: {
    bills: ExtraBill[] | undefined;
    query: string;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    const found = (bills ?? []).filter((b) => matches(query, b.bookingId, serviceTitle(b.serviceType), b.destination, b.customerName, b.helperName));
    return (
        <section className={base.card} id="extra-bills" aria-labelledby="extra-bills-heading">
            <div className={base.cardHead}>
                <h2 id="extra-bills-heading" className={base.cardTitle}>Extra bills</h2>
                {bills && <span className={base.count}>{found.length}</span>}
            </div>
            {!bills && <p className={base.muted}>Loading…</p>}
            {bills && found.length === 0 && <p className={base.muted}>{query ? "Nothing matches your search." : "No unpaid extra bills."}</p>}
            {found.length > 0 && (
                <ul className={base.rows}>
                    {found.map((b) => (
                        <li key={b.bookingId} className={styles.bill}>
                            <div className={base.rowMain}>
                                <h3 className={base.rowTitle}>{serviceTitle(b.serviceType)} <Pill tone="red">Unpaid</Pill></h3>
                                <span className={base.rowFor}>
                                    {b.customerName || "Unnamed customer"} · {b.destination}
                                    {b.helperName ? ` · Helper: ${b.helperName}` : ""}
                                </span>
                                <span className={base.rowWhen}>
                                    <CalendarIcon size={14}/> {formatWhen(b.dateTime)}
                                    {b.overrunHrs ? ` · ${Number(b.overrunHrs)} h extra` : ""}
                                </span>
                            </div>
                            <div className={styles.actions}>
                                <strong>{formatMoney(b.overrunAmount, b.currency)}</strong>
                                <Link href={bookingHref(b.bookingId)} className={base.btnSmall}>View</Link>
                                <ConfirmButton
                                    label="Waive"
                                    question="Waive this bill?"
                                    busy={busy}
                                    onConfirm={() => void run(`/bookings/${encodeURIComponent(b.bookingId)}/waive-extra-bill`, "Extra bill waived.")}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function AdminDashboard({ adminName }: { adminName: string }) {
    const dashboard = useAdminData<DashboardData>("/dashboard", DASHBOARD_POLL_MS);
    const alerts = useAdminData<{ alerts: AdminAlert[] }>("/alerts", ALERT_POLL_MS);
    const bills = useAdminData<{ extraBills: ExtraBill[] }>("/extra-bills", DASHBOARD_POLL_MS);
    const [query, setQuery] = useState("");

    // An action can change any of the three
    const reloadAll = () => {
        dashboard.reload();
        alerts.reload();
        bills.reload();
    };
    const { busy, notice, run } = useAdminAction(reloadAll);

    const data = dashboard.data;
    const openAlerts = alerts.data?.alerts;
    const loadError = dashboard.error ?? alerts.error ?? bills.error;

    const stats = [
        { href: "#alerts", label: "Open alerts", value: openAlerts?.length ?? data?.open_alert_count },
        { href: "#to-approve", label: "To be approved", value: data?.to_be_approved.length },
        { href: "#awaiting", label: "Awaiting customer", value: data?.awaiting_customer.length },
        { href: "#approved", label: "Approved", value: data?.approved.length },
        { href: "#extra-bills", label: "Extra bills", value: bills.data?.extraBills.length },
        { href: "#cancelled", label: "Cancelled", value: data?.cancelled.length },
    ];

    return (
        <AdminShell
            alertCount={openAlerts?.length}
            search={
                <label className={base.search}>
                    <SearchIcon size={16}/>
                    <span className={base.srOnly}>Search bookings</span>
                    <input type="search" placeholder="Search by customer, helper, place or ref…" value={query} onChange={(e) => setQuery(e.target.value)}/>
                </label>
            }
        >
            <section className={base.greeting}>
                <div>
                    <h1>Admin dashboard</h1>
                    <p>Signed in as {adminName}. Times are in India time.</p>
                </div>
                <button type="button" className={base.btnOutline} onClick={reloadAll}>Refresh</button>
            </section>

            <ul className={styles.stats}>
                {stats.map((s) => (
                    <li key={s.href}>
                        <a href={s.href} className={styles.stat}>
                            <strong>{s.value ?? "–"}</strong>
                            <span>{s.label}</span>
                        </a>
                    </li>
                ))}
            </ul>

            {loadError && <p className={`${styles.notice} ${styles.noticeBad}`} role="alert">{loadError}</p>}
            <NoticeBar notice={notice}/>

            <section className={base.card} id="alerts" aria-labelledby="alerts-heading">
                <div className={base.cardHead}>
                    <h2 id="alerts-heading" className={base.cardTitle}>Alerts</h2>
                    {openAlerts && <span className={base.count}>{openAlerts.length} open</span>}
                </div>
                {!openAlerts && <p className={base.muted}>Loading…</p>}
                {openAlerts?.length === 0 && <p className={base.muted}>No open alerts.</p>}
                {openAlerts && openAlerts.length > 0 && (
                    <ul className={styles.alertList}>
                        {openAlerts.map((a) => <AlertItem key={a.alertId} alert={a} busy={busy} run={run}/>)}
                    </ul>
                )}
            </section>

            <BookingSection id="to-approve" title="To be approved" rows={data?.to_be_approved} query={query} empty="No requests are waiting." action="Review"/>
            <BookingSection id="awaiting" title="Awaiting customer" rows={data?.awaiting_customer} query={query} empty="Nothing is waiting on a customer."/>
            <BookingSection id="approved" title="Approved" rows={data?.approved} query={query} empty="No confirmed bookings."/>
            <ExtraBills bills={bills.data?.extraBills} query={query} busy={busy} run={run}/>
            <BookingSection id="cancelled" title="Cancelled" rows={data?.cancelled} query={query} empty="No cancelled bookings."/>
        </AdminShell>
    );
}
