"use client";

import type { BookingDetail } from "../../lib/admin-api";
import { LOCATION_STALE_MS, useHelperLocation } from "../../lib/use-helper-location";
import base from "../dashboard/dashboard.module.css";
import TrackingMap from "../dashboard/tracking-map";
import styles from "./admin-booking.module.css";
import { formatWhen, useAdminData } from "./admin-shared";

type Booking = BookingDetail["booking"];

export function JobProgress({ booking }: { booking: Booking }) {
    const stages = booking.stages ?? [];
    const currentKey = booking.jobStage ?? (
        booking.jobStatus === "completed" ? "completed" : stages.find((stage) => stage.label === booking.stageLabel)?.key
    );
    const currentIndex = stages.findIndex((stage) => stage.key === currentKey);
    const latest = stages[currentIndex];
    const latestLabel = booking.stageLabel ?? latest?.label;
    const currentAt = latest?.at ?? (currentKey === "completed" ? booking.completedAt : null);

    return (
        <section className={base.card} aria-labelledby="progress-heading">
            <h2 id="progress-heading" className={base.cardTitle}>Job progress</h2>
            {latestLabel ? (
                <div className={styles.latestStep}>
                    <span>Latest step</span>
                    <strong>{latestLabel}</strong>
                    {currentAt && <time dateTime={currentAt}>{formatWhen(currentAt)}</time>}
                </div>
            ) : (
                <p className={base.muted}>No job steps recorded yet.</p>
            )}
            {stages.length > 0 && (
                <ol className={styles.progressList}>
                    {stages.map((stage, index) => {
                        const at = stage.at ?? (stage.key === "completed" ? booking.completedAt : null);
                        const current = stage.key === currentKey;
                        return (
                            <li key={stage.key} className={styles.progressStep} aria-current={current ? "step" : undefined}>
                                <span className={styles.stepDot} aria-hidden="true" data-recorded={Boolean(at)}/>
                                <div>
                                    <strong>{stage.label}</strong>
                                    {at ? <time dateTime={at}>{formatWhen(at)}</time> : <span>{current ? "Current step" : index < currentIndex ? "Skipped" : "Upcoming"}</span>}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}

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
                        status={fresh ? "Live location" : "Last known location"}
                        detail={formatWhen(new Date(live.timestamp).toISOString())}
                        live={fresh}
                    />
                </div>
            ) : <p className={base.muted} role="status">{status}</p>}
        </section>
    );
}
