"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authClient } from "../../lib/auth-client";
import { formatMoney } from "../../lib/currency";
import { ArrowLeft } from "../landing/icons";
import PayButton from "../pay-button";
import BookingView, { type Person, type ViewBooking } from "./booking-view";
import CancelBooking from "./cancel-booking";
import styles from "./booking-details.module.css";

// GET /bookings/mine/:bookingId
type Details = {
    booking: ViewBooking & { approvalMode: "auto" | "admin"; quoteAmount: number | null; currency: string; paymentStatus: string; overrunAmount?: number | null; overrunStatus?: string };
    helper: Person | null;
    tracking: { token: string } | null;
};

// The booking from the backend, with the helper and a tracking token
// `version` changes to load it again, after paying
function useBookingDetails(bookingId: string, signedIn: boolean, version: number) {
    const [loaded, setLoaded] = useState<Details | { error: string } | null>(null);
    useEffect(() => {
        if (!signedIn) return;
        const controller = new AbortController();
        (async () => {
            const tokenRes = await fetch("/api/rt-token", { signal: controller.signal });
            if (!tokenRes.ok) throw new Error(`Couldn't check you're signed in (HTTP ${tokenRes.status}).`);
            const { token }: { token: string } = await tokenRes.json();
            const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/mine/${encodeURIComponent(bookingId)}`, {
                headers: { authorization: `Bearer ${token}` },
                signal: controller.signal,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
            setLoaded(data as Details);
        })().catch((error: Error) => {
            if (error.name !== "AbortError") setLoaded({ error: error.message });
        });
        return () => controller.abort();
    }, [bookingId, signedIn, version]);
    return loaded;
}

// The customer's page for one of their bookings
export default function BookingDetails({ bookingId }: { bookingId: string }) {
    const { data: session, isPending } = authClient.useSession();
    const [version, setVersion] = useState(0);
    const loaded = useBookingDetails(bookingId, Boolean(session), version);
    const details = loaded && "booking" in loaded ? loaded : null;

    if (isPending || (session && !loaded)) return <div className={styles.shell}><p className={styles.muted}>Loading your booking…</p></div>;
    if (!session) {
        return (
            <div className={styles.shell}>
                <p className={styles.muted}>Please sign in to see this booking.</p>
                <Link href={`/login?callbackURL=${encodeURIComponent(`/dashboard/bookings/${bookingId}`)}`} className={styles.btnRed}>
                    Sign in
                </Link>
            </div>
        );
    }
    if (!details) {
        return (
            <div className={styles.shell}>
                <Link href="/dashboard" className={styles.back}><ArrowLeft size={12}/> My dashboard</Link>
                <p className={styles.error} role="alert">Couldn&apos;t load this booking: {loaded && "error" in loaded ? loaded.error : ""}</p>
            </div>
        );
    }

    const { booking: b, helper, tracking } = details;
    const canPay = (b.approvalStatus === "accepted" || b.approvalStatus === "awaiting_payment") && b.quoteAmount !== null && b.paymentStatus === "unpaid";
    // The extra bill for a job that ran over (emailed to the customer when the job finished)
    const canPayExtra = b.overrunStatus === "due" && b.overrunAmount != null && b.overrunAmount > 0;
    return (
        <BookingView
            viewer="customer"
            booking={b}
            helper={helper}
            trackingToken={tracking?.token}
            back={{ href: "/dashboard", label: "My dashboard" }}
            priceAction={canPay ? (
                <PayButton
                    bookingId={b.bookingId}
                    label={`Pay ${formatMoney(b.quoteAmount!, b.currency)}`}
                    className={styles.btnRed}
                    errorClassName={styles.error}
                    onSettled={() => setVersion((v) => v + 1)}
                />
            ) : canPayExtra && (
                <PayButton
                    bookingId={b.bookingId}
                    kind="overrun"
                    label={`Pay extra time ${formatMoney(b.overrunAmount!, b.currency)}`}
                    className={styles.btnRed}
                    errorClassName={styles.error}
                    onSettled={() => setVersion((v) => v + 1)}
                />
            )}
        >
            {/* Under the page: cancel, with the 48-hour refund rule */}
            <CancelBooking booking={b} onCancelled={() => setVersion((v) => v + 1)}/>
        </BookingView>
    );
}
