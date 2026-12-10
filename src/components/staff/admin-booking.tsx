"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BookingView, { type ViewBooking } from "../dashboard/booking-view";
import { staffApi } from "./staff-api";
import styles from "./staff.module.css";

// GET /admin/bookings/:id (the fields this page uses)
type Detail = {
    booking: ViewBooking & { currency: string; overrunStatus: string };
    customer: { name: string | null; email: string | null; phoneNumber: string | null } | null;
    helper: { id: string; name: string | null; phoneNumber: string | null } | null;
};

type Helper = { id: string; name: string };

const OPEN = ["pending_approval", "quoted", "accepted", "confirmed"];

export default function AdminBooking({ bookingId }: { bookingId: string }) {
    const [detail, setDetail] = useState<Detail | null>(null);
    const [helpers, setHelpers] = useState<Helper[] | null>(null);
    // Lets the map show the helper's live location, like the customer sees it
    const [trackingToken, setTrackingToken] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const id = encodeURIComponent(bookingId);
        const [d, h, t] = await Promise.all([
            staffApi<Detail>(`/admin/bookings/${id}`),
            staffApi<{ helpers: Helper[] }>(`/admin/bookings/${id}/available-helpers`),
            staffApi<{ tracking: { token: string } | null }>(`/admin/tracking/${id}`),
        ]);
        if (d.error) return setError(d.error);
        setDetail(d.data!);
        setHelpers(h.data?.helpers ?? []);
        setTrackingToken(t.data?.tracking?.token ?? null);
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

    // The same page the customer sees (view only: the helper marks the job's steps), with
    // the admin's own actions under it
    return (
        <BookingView
            viewer="admin"
            booking={booking}
            helper={helper}
            customer={customer}
            trackingToken={trackingToken}
            back={{ href: "/admin", label: "All bookings" }}
        >
            <div className={styles.main} style={{ width: "100%", padding: "24px 0 0" }}>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                {notice && <p role="status" className={styles.notice}>{notice}</p>}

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
            </div>
        </BookingView>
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
