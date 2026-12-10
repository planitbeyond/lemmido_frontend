"use client";

import { useState } from "react";
import Link from "next/link";
import type { AdminAlert, BookingDetail, ResolvedAlert } from "../../lib/admin-api";
import base from "../dashboard/dashboard.module.css";
import styles from "./admin.module.css";
import {
    AdminShell,
    ConfirmButton,
    formatMoney,
    formatWhen,
    HelperSelect,
    NoticeBar,
    Pill,
    ReasonForm,
    serviceTitle,
    statusOf,
    useAdminAction,
    useAdminData,
} from "./admin-shared";

// Bookings in these statuses still take up their helper's time
const OPEN = ["awaiting_payment", "pending_approval", "quoted", "accepted", "confirmed"];

type Booking = BookingDetail["booking"];
type Run = ReturnType<typeof useAdminAction>["run"];

// The backend refuses a helper change in these two cases (JOB_ENDED, HOLD_ENDED),
// so the form isn't offered. `now` is when the page loaded.
function whyHelperIsFixed(b: Booking, now: number) {
    if (b.jobStatus === "completed" || (b.jobStatus === "scheduled" && Date.parse(b.endsAt) <= now)) {
        return "The job is over, so its helper can't be changed.";
    }
    if (b.approvalMode === "admin" && (b.approvalStatus === "quoted" || b.approvalStatus === "accepted")
        && b.payBy !== null && Date.parse(b.payBy) <= now) {
        return "The payment window has passed, so no helper is held. One is assigned when the customer pays.";
    }
    return null;
}

// Rupees as typed ("1500" or "1500.50") to paise, or null when it isn't an amount above 0
function toPaise(rupees: string) {
    const paise = Math.round(Number(rupees) * 100);
    return Number.isFinite(paise) && paise > 0 ? paise : null;
}

function ApproveForm({ booking, busy, run }: { booking: Booking; busy: boolean; run: Run }) {
    const [amount, setAmount] = useState("");
    const [helperId, setHelperId] = useState("");
    const [rate, setRate] = useState("");
    // Only the backend knows whether the service has an hourly rate: it asks for one when it doesn't
    const [needsRate, setNeedsRate] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const paise = toPaise(amount);
    const ratePaise = toPaise(rate);

    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!paise || !helperId || (needsRate && !ratePaise)) return;
                const failure = await run(`/bookings/${encodeURIComponent(booking.bookingId)}/approve`, "Booking approved and quote saved.", {
                    quote_amount: paise,
                    currency: booking.currency,
                    helper_id: helperId,
                    ...(needsRate ? { overrun_rate: ratePaise } : {}),
                });
                if (failure?.code === "OVERRUN_RATE_REQUIRED") setNeedsRate(true);
                if (failure) setRefresh((n) => n + 1);
            }}
        >
            <label className={styles.field}>
                <span>Quote ({booking.currency}, in rupees)</span>
                <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1500"/>
                {paise !== null && <small>The customer is quoted {formatMoney(paise, booking.currency)}</small>}
            </label>
            {needsRate && (
                <label className={styles.field}>
                    <span>Extra-time rate per hour (this service has none)</span>
                    <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={rate} onChange={(e) => setRate(e.target.value)} placeholder="300"/>
                </label>
            )}
            <HelperSelect bookingId={booking.bookingId} value={helperId} onChange={setHelperId} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !paise || !helperId || (needsRate && !ratePaise)}>
                Approve and send quote
            </button>
        </form>
    );
}

function ChangeHelperForm({ bookingId, currentId, busy, run }: { bookingId: string; currentId: string | undefined; busy: boolean; run: Run }) {
    const [helperId, setHelperId] = useState("");
    const [refresh, setRefresh] = useState(0);
    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!helperId) return;
                const failure = await run(`/bookings/${encodeURIComponent(bookingId)}/change-helper`, "Helper changed.", { helper_id: helperId });
                if (failure) setRefresh((n) => n + 1);
                else setHelperId("");
            }}
        >
            <HelperSelect bookingId={bookingId} value={helperId} onChange={setHelperId} excludeId={currentId} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !helperId}>
                {currentId ? "Change helper" : "Assign helper"}
            </button>
        </form>
    );
}

function Actions({ detail, now, busy, run }: { detail: BookingDetail; now: number; busy: boolean; run: Run }) {
    const b = detail.booking;
    const path = `/bookings/${encodeURIComponent(b.bookingId)}`;
    const pending = b.approvalStatus === "pending_approval";
    const open = OPEN.includes(b.approvalStatus);
    const fixed = whyHelperIsFixed(b, now);

    return (
        <>
            {pending && (
                <>
                    <section className={base.card} aria-labelledby="approve-heading">
                        <h2 id="approve-heading" className={base.cardTitle}>Approve</h2>
                        {Date.parse(b.confirmBy) <= now ? (
                            <p className={base.muted}>
                                It&apos;s too late to approve this booking: the deadline to confirm it was {formatWhen(b.confirmBy)}.
                            </p>
                        ) : (
                            <>
                                <p className={base.muted}>Approve before {formatWhen(b.confirmBy)}.</p>
                                <ApproveForm booking={b} busy={busy} run={run}/>
                            </>
                        )}
                    </section>
                    <section className={base.card} aria-labelledby="deny-heading">
                        <h2 id="deny-heading" className={base.cardTitle}>Deny</h2>
                        <ReasonForm label="Reason" submit="Deny request" busy={busy}
                            onSubmit={(reason) => void run(`${path}/deny`, "Request denied.", { denial_reason: reason })}/>
                    </section>
                </>
            )}
            {open && !pending && (
                <>
                    <section className={base.card} aria-labelledby="change-heading">
                        <h2 id="change-heading" className={base.cardTitle}>Helper</h2>
                        {fixed
                            ? <p className={base.muted}>{fixed}</p>
                            : <ChangeHelperForm bookingId={b.bookingId} currentId={detail.helper?.id} busy={busy} run={run}/>}
                    </section>
                    <section className={base.card} aria-labelledby="cancel-heading">
                        <h2 id="cancel-heading" className={base.cardTitle}>Cancel booking</h2>
                        <ReasonForm label="Cancellation reason" submit="Cancel booking" busy={busy}
                            onSubmit={(reason) => void run(`${path}/cancel`, "Booking cancelled.", { cancellation_reason: reason })}/>
                    </section>
                </>
            )}
            {b.overrunStatus === "due" && (
                <section className={base.card} aria-labelledby="bill-heading">
                    <h2 id="bill-heading" className={base.cardTitle}>Extra bill</h2>
                    <p>{formatMoney(b.overrunAmount, b.currency)} unpaid{b.overrunHrs ? ` for ${Number(b.overrunHrs)} h extra` : ""}.</p>
                    <div className={styles.actions}>
                        <ConfirmButton label="Waive bill" question="Waive this bill?" busy={busy}
                            onConfirm={() => void run(`${path}/waive-extra-bill`, "Extra bill waived.")}/>
                    </div>
                </section>
            )}
        </>
    );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt>{label}</dt>
            <dd>{children}</dd>
        </div>
    );
}

function Details({ detail }: { detail: BookingDetail }) {
    const { booking: b, customer, helper } = detail;
    return (
        <section className={base.card} aria-labelledby="details-heading">
            <h2 id="details-heading" className={base.cardTitle}>Details</h2>
            <dl className={base.facts}>
                <Fact label="Customer">
                    {customer?.name || "Unnamed customer"}
                    {customer?.phoneNumber && <small>{customer.phoneNumber}</small>}
                    {customer?.email && <small>{customer.email}</small>}
                </Fact>
                <Fact label="Helper">
                    {helper ? helper.name || helper.id : "Not assigned"}
                    {helper?.phoneNumber && <small>{helper.phoneNumber}</small>}
                </Fact>
                <Fact label="Date & time">{formatWhen(b.dateTime)}</Fact>
                <Fact label="Helper's time, base to base">
                    {formatWhen(b.jobStartsAt)}
                    <small>to {formatWhen(b.endsAt)} ({Number(b.effortHrs)} h)</small>
                </Fact>
                <Fact label="Destination">
                    {b.destination}
                    {b.pickup && <small>From {b.pickup}</small>}
                </Fact>
                <Fact label="Vehicle">{b.vehicleSource === "customer" ? "Customer's" : b.vehicleSource === "ours" ? "Lemmido" : "—"}</Fact>
                <Fact label="Price">
                    {formatMoney(b.quoteAmount, b.currency)}
                    <small>{b.paymentStatus === "paid" ? "Paid" : b.paymentStatus === "late" ? "Payment late" : "Not paid"}</small>
                </Fact>
                <Fact label="Extra time, per hour">{b.overrunRate > 0 ? formatMoney(b.overrunRate, b.currency) : "Not set"}</Fact>
                <Fact label="Approval">{b.approvalMode === "admin" ? "Needs an admin" : "Automatic"}</Fact>
                <Fact label="Confirm by (approve and pay before this)">{formatWhen(b.confirmBy)}</Fact>
                {b.payBy && <Fact label="Pay by">{formatWhen(b.payBy)}</Fact>}
                {b.expectedEndAt && b.jobStatus === "running_over" && <Fact label="Now expected back">{formatWhen(b.expectedEndAt)}</Fact>}
                {b.completedAt && <Fact label="Completed">{formatWhen(b.completedAt)}</Fact>}
                <Fact label="Requested">{formatWhen(b.createdAt)}</Fact>
            </dl>
            {b.description && (
                <div>
                    <h3 className={styles.subhead}>Notes from the customer</h3>
                    <p className={styles.notes}>{b.description}</p>
                </div>
            )}
            {b.denialReason && <p><strong>Denied:</strong> {b.denialReason}</p>}
            {b.cancellationReason && <p><strong>Cancelled:</strong> {b.cancellationReason}</p>}
        </section>
    );
}

export default function AdminBooking({ bookingId, adminName }: { bookingId: string; adminName: string }) {
    const id = encodeURIComponent(bookingId);
    const detail = useAdminData<BookingDetail>(`/bookings/${id}`);
    const history = useAdminData<{ alerts: ResolvedAlert[] }>(`/bookings/${id}/alerts`);
    const alerts = useAdminData<{ alerts: AdminAlert[] }>("/alerts", 30 * 1000);
    // When the page loaded, for the deadlines
    const [now] = useState(() => Date.now());

    const { busy, notice, run } = useAdminAction(() => {
        detail.reload();
        history.reload();
        alerts.reload();
    });

    const b = detail.data?.booking;
    const status = b && statusOf(b.approvalStatus, b.jobStatus);
    // Open alerts about this booking, or naming it as the appointment at risk
    const related = (alerts.data?.alerts ?? []).filter(
        (a) => a.booking.bookingId === bookingId || a.nextBooking?.bookingId === bookingId,
    );

    return (
        <AdminShell adminName={adminName} alertCount={alerts.data?.alerts.length}>
            <Link href="/admin" className={styles.link}>← Admin dashboard</Link>
            {!detail.data && !detail.error && <p className={base.muted}>Loading the booking…</p>}
            {detail.error && <p className={`${styles.notice} ${styles.noticeBad}`} role="alert">{detail.error}</p>}
            <NoticeBar notice={notice}/>
            {detail.data && b && status && (
                <>
                    <section className={base.greeting}>
                        <div>
                            <h1>{serviceTitle(b.serviceType)} <Pill tone={status.tone}>{status.label}</Pill></h1>
                            <p>{b.bookingId}</p>
                        </div>
                    </section>
                    {related.length > 0 && (
                        <p className={`${styles.notice} ${styles.noticeBad}`}>
                            {related.length} open alert{related.length === 1 ? "" : "s"} about this booking.{" "}
                            <Link href="/admin#alerts" className={styles.link}>Go to alerts</Link>
                        </p>
                    )}
                    <Details detail={detail.data}/>
                    <Actions detail={detail.data} now={now} busy={busy} run={run}/>
                    <section className={base.card} aria-labelledby="history-heading">
                        <h2 id="history-heading" className={base.cardTitle}>Alert history</h2>
                        {!history.data && <p className={base.muted}>{history.error ?? "Loading…"}</p>}
                        {history.data?.alerts.length === 0 && <p className={base.muted}>No resolved alerts for this booking.</p>}
                        {history.data && history.data.alerts.length > 0 && (
                            <ul className={base.rows}>
                                {history.data.alerts.map((a) => (
                                    <li key={a.alertId}>
                                        <p>{a.message}</p>
                                        <p className={base.muted}>
                                            {a.resolution?.replace(/_/g, " ") ?? "Resolved"} by {a.resolvedByName || "the system"} · {formatWhen(a.resolvedAt)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </AdminShell>
    );
}
