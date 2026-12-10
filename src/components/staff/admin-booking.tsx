"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatMoney } from "../../lib/currency";
import { formatWhen, serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// GET /admin/bookings/:id (the fields this page shows)
type Detail = {
    booking: {
        bookingId: string;
        serviceType: string;
        description: string | null;
        pickup: string | null;
        destination: string;
        dateTime: string;
        endsAt: string;
        serviceHrs: string | null;
        jobStatus: string;
        // The helper's current step in words, and every step with when it was marked
        stageLabel: string | null;
        stages: { key: string; label: string; at: string | null }[];
        approvalMode: string;
        approvalStatus: string;
        quoteAmount: number | null;
        currency: string;
        confirmBy: string;
        payBy: string | null;
        paymentStatus: string;
        overrunAmount: number | null;
        overrunStatus: string;
        denialReason: string | null;
        cancellationReason: string | null;
    };
    customer: { name: string | null; email: string | null; phoneNumber: string | null } | null;
    helper: { id: string; name: string | null; phoneNumber: string | null } | null;
};

type Helper = { id: string; name: string };

const OPEN = ["pending_approval", "quoted", "accepted", "confirmed"];

export default function AdminBooking({ bookingId }: { bookingId: string }) {
    const [detail, setDetail] = useState<Detail | null>(null);
    const [helpers, setHelpers] = useState<Helper[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const id = encodeURIComponent(bookingId);
        const [d, h] = await Promise.all([
            staffApi<Detail>(`/admin/bookings/${id}`),
            staffApi<{ helpers: Helper[] }>(`/admin/bookings/${id}/available-helpers`),
        ]);
        if (d.error) return setError(d.error);
        setDetail(d.data!);
        setHelpers(h.data?.helpers ?? []);
    }, [bookingId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
        load();
    }, [load]);

    // Runs one admin action, then reloads the booking
    async function act(path: string, body: unknown, done: string) {
        setBusy(true);
        setError(null);
        setNotice(null);
        const res = await staffApi(`/admin/bookings/${encodeURIComponent(bookingId)}/${path}`, { method: "POST", body });
        setBusy(false);
        if (res.error) return setError(res.error);
        setNotice(done);
        await load();
    }

    if (!detail) {
        return (
            <>
                <Link href="/admin" className={styles.backLink}>← All bookings</Link>
                {error ? <p role="alert" className={styles.error}>{error}</p> : <p className={styles.muted}>Loading booking…</p>}
            </>
        );
    }

    const { booking, customer, helper } = detail;
    const isOpen = OPEN.includes(booking.approvalStatus);
    const helperOptions = (helpers ?? []).filter((h) => h.id !== helper?.id);

    return (
        <>
            <Link href="/admin" className={styles.backLink}>← All bookings</Link>
            <div className={styles.pageHead}>
                <h1>{serviceLabel(booking.serviceType)} · {booking.bookingId}</h1>
                <span className={styles.badge}>{statusLabel(booking.approvalStatus)}</span>
            </div>

            {error && <p role="alert" className={styles.error}>{error}</p>}
            {notice && <p role="status" className={styles.notice}>{notice}</p>}

            <div className={styles.grid2}>
                <section className={styles.card}>
                    <h2>Booking</h2>
                    <dl className={styles.details}>
                        <dt>When</dt><dd>{formatWhen(booking.dateTime)} – {formatWhen(booking.endsAt)}</dd>
                        {booking.pickup && <><dt>Pickup</dt><dd>{booking.pickup}</dd></>}
                        <dt>Destination</dt><dd>{booking.destination}</dd>
                        {booking.serviceHrs && <><dt>Hours</dt><dd>{booking.serviceHrs}</dd></>}
                        {booking.description && <><dt>Notes</dt><dd>{booking.description}</dd></>}
                        <dt>Approval</dt><dd>{statusLabel(booking.approvalMode)} · confirm by {formatWhen(booking.confirmBy)}</dd>
                        <dt>Quote</dt><dd>{booking.quoteAmount !== null ? formatMoney(booking.quoteAmount, booking.currency) : "Not quoted"}</dd>
                        <dt>Payment</dt><dd>{statusLabel(booking.paymentStatus)}{booking.payBy && ` · pay by ${formatWhen(booking.payBy)}`}</dd>
                        <dt>Job</dt>
                        <dd>
                            {statusLabel(booking.jobStatus)}
                            {booking.stageLabel && booking.jobStatus !== "completed" && ` · ${booking.stageLabel}`}
                        </dd>
                        {booking.stages.some((st) => st.at) && (
                            <>
                                <dt>Steps</dt>
                                <dd>
                                    {booking.stages.filter((st) => st.at).map((st) => (
                                        <div key={st.key}>{st.label} · {formatWhen(st.at!)}</div>
                                    ))}
                                </dd>
                            </>
                        )}
                        {booking.overrunStatus !== "none" && (
                            <><dt>Extra bill</dt><dd>{statusLabel(booking.overrunStatus)}{booking.overrunAmount !== null && ` · ${formatMoney(booking.overrunAmount, booking.currency)}`}</dd></>
                        )}
                        {booking.denialReason && <><dt>Denied</dt><dd>{booking.denialReason}</dd></>}
                        {booking.cancellationReason && <><dt>Cancelled</dt><dd>{booking.cancellationReason}</dd></>}
                    </dl>
                </section>

                <section className={styles.card}>
                    <h2>People</h2>
                    <dl className={styles.details}>
                        <dt>Customer</dt><dd>{customer?.name ?? "—"}</dd>
                        <dt>Email</dt><dd>{customer?.email ?? "—"}</dd>
                        <dt>Phone</dt><dd>{customer?.phoneNumber ? <a className={styles.link} href={`tel:${customer.phoneNumber}`}>{customer.phoneNumber}</a> : "—"}</dd>
                        <dt>Helper</dt><dd>{helper?.name ?? "Not assigned"}</dd>
                        {helper?.phoneNumber && <><dt>Helper phone</dt><dd><a className={styles.link} href={`tel:${helper.phoneNumber}`}>{helper.phoneNumber}</a></dd></>}
                    </dl>
                </section>
            </div>

            {booking.approvalStatus === "pending_approval" && (
                <div className={styles.grid2}>
                    <section className={styles.card}>
                        <h2>Approve with a quote</h2>
                        <form
                            className={styles.form}
                            onSubmit={(e) => {
                                e.preventDefault();
                                const f = new FormData(e.currentTarget);
                                const rate = String(f.get("overrun_rate") ?? "").trim();
                                act("approve", {
                                    quote_amount: Math.round(Number(f.get("quote")) * 100),
                                    currency: booking.currency,
                                    helper_id: String(f.get("helper_id")),
                                    ...(rate ? { overrun_rate: Math.round(Number(rate) * 100) } : {}),
                                }, "Approved and quoted.");
                            }}
                        >
                            <label className={styles.field}>
                                Quote ({booking.currency})
                                <input name="quote" type="number" min="1" step="0.01" required/>
                            </label>
                            <HelperSelect helpers={helperOptions}/>
                            <label className={styles.field}>
                                Extra time per hour ({booking.currency}, only if the service has no hourly rate)
                                <input name="overrun_rate" type="number" min="1" step="0.01"/>
                            </label>
                            <div className={styles.actions}>
                                <button type="submit" className={styles.button} disabled={busy || helperOptions.length === 0}>Approve</button>
                            </div>
                        </form>
                    </section>
                    <ReasonForm title="Deny request" button="Deny" busy={busy} onSubmit={(reason) => act("deny", { denial_reason: reason }, "Request denied.")}/>
                </div>
            )}

            {isOpen && booking.approvalStatus !== "pending_approval" && (
                <div className={styles.grid2}>
                    {booking.jobStatus !== "completed" && (
                        <section className={styles.card}>
                            <h2>{helper ? "Change helper" : "Assign helper"}</h2>
                            <form
                                className={styles.form}
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    const helperId = String(new FormData(e.currentTarget).get("helper_id"));
                                    act("change-helper", { helper_id: helperId }, "Helper changed.");
                                }}
                            >
                                <HelperSelect helpers={helperOptions}/>
                                <div className={styles.actions}>
                                    <button type="submit" className={styles.button} disabled={busy || helperOptions.length === 0}>Save</button>
                                </div>
                            </form>
                        </section>
                    )}
                    <ReasonForm title="Cancel booking" button="Cancel booking" busy={busy} onSubmit={(reason) => act("cancel", { cancellation_reason: reason }, "Booking cancelled.")}/>
                </div>
            )}

            {booking.overrunStatus === "due" && (
                <section className={styles.card}>
                    <h2>Extra bill</h2>
                    <p className={styles.muted}>Waive it when the delay wasn&apos;t the customer&apos;s fault.</p>
                    <div className={styles.actions}>
                        <button type="button" className={styles.ghostButton} disabled={busy} onClick={() => act("waive-extra-bill", {}, "Extra bill waived.")}>
                            Waive extra bill
                        </button>
                    </div>
                </section>
            )}
        </>
    );
}

function HelperSelect({ helpers }: { helpers: Helper[] }) {
    if (helpers.length === 0) return <p className={styles.muted}>No other helper is free for this booking.</p>;
    return (
        <label className={styles.field}>
            Helper (free for this time)
            <select name="helper_id" required defaultValue="">
                <option value="" disabled>Choose a helper</option>
                {helpers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
        </label>
    );
}

function ReasonForm({ title, button, busy, onSubmit }: { title: string; button: string; busy: boolean; onSubmit: (reason: string) => void }) {
    return (
        <section className={styles.card}>
            <h2>{title}</h2>
            <form
                className={styles.form}
                onSubmit={(e) => {
                    e.preventDefault();
                    const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
                    if (reason && confirm(`${title}? The customer will be told.`)) onSubmit(reason);
                }}
            >
                <label className={styles.field}>
                    Reason (shown to the customer)
                    <textarea name="reason" rows={3} required/>
                </label>
                <div className={styles.actions}>
                    <button type="submit" className={styles.ghostButton} disabled={busy}>{button}</button>
                </div>
            </form>
        </section>
    );
}
