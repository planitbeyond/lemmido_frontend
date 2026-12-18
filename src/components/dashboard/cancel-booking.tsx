"use client";

import { useState } from "react";
import { formatMoney } from "../../lib/currency";
import styles from "./cancel-booking.module.css";

// Cancelling this long or more before the service time is refunded in full; closer to
// it, nothing is refunded (the API's REFUND_CUTOFF_HOURS, apps/api/src/cancellation.ts)
const REFUND_CUTOFF_HOURS = 48;
const CANCELLABLE = ["awaiting_payment", "pending_approval", "quoted", "accepted", "confirmed"];

type Booking = {
    bookingId: string;
    approvalStatus: string;
    jobStatus: string;
    dateTime: string;
    paymentStatus?: string;
    quoteAmount?: number | null;
    currency?: string;
};

type CancelResponse = {
    refund?: { status: "refunded" | "due" | "none" | "not_refundable"; amount?: number; currency?: string };
    error?: string;
};

// Whether the customer can still cancel: an open (or unpaid) booking whose service
// hasn't started
export function canCancel(b: Booking) {
    return CANCELLABLE.includes(b.approvalStatus) && b.jobStatus === "scheduled";
}

// The customer's grey "Cancel booking" button on their booking page, with the 48-hour
// notice under it, then a confirm step with an optional reason. `onCancelled` reloads
// the page's data.
export default function CancelBooking({ booking: b, onCancelled }: { booking: Booking; onCancelled: () => void }) {
    const [confirming, setConfirming] = useState(false);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string | null>(null);

    if (done) return <section className={styles.card}><p className={styles.done} role="status">{done}</p></section>;
    if (!canCancel(b)) return null;

    async function cancel() {
        setBusy(true);
        setError(null);
        try {
            const tokenRes = await fetch("/api/rt-token");
            if (!tokenRes.ok) throw new Error("Please sign in again.");
            const { token }: { token: string } = await tokenRes.json();
            const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/mine/${encodeURIComponent(b.bookingId)}/cancel`, {
                method: "POST",
                headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
                body: JSON.stringify(reason.trim() ? { reason: reason.trim() } : {}),
            });
            const data = (await res.json().catch(() => ({}))) as CancelResponse;
            if (!res.ok) throw new Error(data.error ?? `Couldn't cancel (HTTP ${res.status})`);
            const refund = data.refund;
            const money = refund?.amount != null ? formatMoney(refund.amount, refund.currency ?? "INR") : "your payment";
            setDone(
                refund?.status === "refunded" ? `Your booking is cancelled. ${money} is on its way back to you; banks usually take 5–7 working days.`
                : refund?.status === "due" ? `Your booking is cancelled. Your refund of ${money} is being processed automatically.`
                : refund?.status === "not_refundable" ? "Your booking is cancelled. As it was within 48 hours of the service, it isn't refunded."
                : "Your booking is cancelled.",
            );
            onCancelled();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't cancel. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.card} aria-label="Cancel booking">
            {!confirming ? (
                <button type="button" className={styles.cancelButton} onClick={() => setConfirming(true)}>
                    Cancel booking
                </button>
            ) : (
                <div className={styles.confirm}>
                    <label htmlFor="cancel-reason">Reason (optional)</label>
                    <textarea
                        id="cancel-reason"
                        rows={2}
                        maxLength={500}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Plans changed"
                    />
                    {error && <p className={styles.error} role="alert">{error}</p>}
                    <div className={styles.actions}>
                        <button type="button" className={styles.dangerButton} disabled={busy} onClick={cancel}>
                            {busy ? "Cancelling…" : "Yes, cancel booking"}
                        </button>
                        <button type="button" className={styles.keepButton} disabled={busy} onClick={() => setConfirming(false)}>
                            Keep booking
                        </button>
                    </div>
                </div>
            )}
            <p className={styles.policy}>Cancellations within {REFUND_CUTOFF_HOURS} hours of the service are not refundable.</p>
        </section>
    );
}
