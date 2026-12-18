"use client";

import type { BookingDetail } from "../../lib/admin-api";
import { LOCATION_STALE_MS, useHelperLocation } from "../../lib/use-helper-location";
import base from "../dashboard/dashboard.module.css";
import TrackingMap from "../dashboard/tracking-map";
import { liveTarget } from "../dashboard/booking-view";
import styles from "./admin-booking.module.css";
import { formatWhen, useAdminData } from "./admin-shared";

type Booking = BookingDetail["booking"];

export function JobTracking({ booking, now }: { booking: Booking; now: number }) {
    const configured = Boolean(process.env.NEXT_PUBLIC_REALTIME_URL);
    // Refresh before the 12-hour tracking token expires.
    const tracking = useAdminData<{ tracking: { token: string } | null }>(
        configured ? `/tracking/${encodeURIComponent(booking.bookingId)}` : null,
        11 * 60 * 60 * 1000,
    );
    const { live, connected } = useHelperLocation(tracking.data?.tracking?.token);
    const fresh = Boolean(live && connected && now - live.timestamp < LOCATION_STALE_MS);
    const status = !configured || (tracking.data && !tracking.data.tracking) ? "Live tracking is unavailable for this booking."
        : tracking.error ? "Couldn’t load live tracking."
        : connected ? "Waiting for the helper to share their location."
        : "Connecting to live tracking…";

    return (
        <section className={base.card} aria-labelledby="tracking-heading">
            <h2 id="tracking-heading" className={base.cardTitle}>Helper location</h2>
            {live ? (
                <div className={styles.trackingMap}>
                    <TrackingMap
                        pickup={booking.pickup}
                        destination={booking.destination}
                        helper={live}
                        // The helper's current step on their marker, and the live route to where they're heading
                        helperStatus={booking.stageLabel ?? null}
                        heading={liveTarget({ pickup: booking.pickup, jobStage: booking.jobStage ?? null, jobStatus: booking.jobStatus }, false)}
                        status={fresh ? "Live location" : "Last known location"}
                        detail={formatWhen(new Date(live.timestamp).toISOString())}
                        live={fresh}
                    />
                </div>
            ) : <p className={base.muted} role="status">{status}</p>}
        </section>
    );
}
