"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BookingView from "../dashboard/booking-view";
import type { Job } from "./helper-jobs";
import { useLocationSharing } from "./helper-location";
import { staffApi } from "./staff-api";
import styles from "./staff.module.css";

// One job, on the same page the customer sees (map, progress, details). Only here can
// the job's progress be changed: the helper marks its steps one by one. Their location
// is shared by the portal itself while the job runs (helper-location.tsx).
export default function HelperJob({ bookingId }: { bookingId: string }) {
    const [job, setJob] = useState<Job | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const sharing = useLocationSharing();

    const load = useCallback(async () => {
        const res = await staffApi<{ job: Job }>(`/helper/jobs/${encodeURIComponent(bookingId)}`);
        if (res.error) setError(res.error);
        else if (res.data) setJob(res.data.job);
    }, [bookingId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
        load();
    }, [load]);

    // Marks a step. Finishing asks first: it ends the job and works out any extra time.
    async function mark(stage: string) {
        if (stage === "completed" && !confirm("Finish this job? Do this when you're back at base.")) return;
        setBusy(true);
        setError(null);
        const res = await staffApi<{ job: Job }>(`/helper/jobs/${encodeURIComponent(bookingId)}/stage`, { method: "POST", body: { stage } });
        setBusy(false);
        if (res.error) return setError(res.error);
        if (res.data?.job) setJob(res.data.job);
        // Starting the job turns sharing on, finishing it off: no need to wait for the next check
        sharing.refresh();
    }

    if (!job) {
        return (
            <>
                <Link href="/helper/jobs" className={styles.backLink}>← My jobs</Link>
                {error ? <p role="alert" className={styles.error}>{error}</p> : <p className={styles.muted}>Loading job…</p>}
            </>
        );
    }

    const running = job.jobStatus === "in_progress" || job.jobStatus === "running_over";
    const canStart = job.approvalStatus === "confirmed" && job.jobStatus === "scheduled";
    const current = job.stages.findIndex((s) => s.key === job.jobStage);
    const next = job.stages[current + 1];
    const markedAt = new Map((job.events ?? []).map((e) => [e.stage, e.at]));

    const statusActions = (
        <div className={styles.form} style={{ marginTop: 16 }}>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            {job.approvalStatus !== "confirmed" && (
                <p className={styles.muted}>This booking isn&apos;t confirmed yet (waiting on the customer). You can start it once it is.</p>
            )}
            {(canStart || running) && next && (
                <div className={styles.actions}>
                    <button type="button" className={styles.button} disabled={busy} onClick={() => mark(next.key)}>
                        {busy ? "Saving…" : next.action}
                    </button>
                    {/* For a job whose remaining steps didn't happen, e.g. no return trip */}
                    {running && next.key !== "completed" && (
                        <button type="button" className={styles.ghostButton} disabled={busy} onClick={() => mark("completed")}>
                            Finish job
                        </button>
                    )}
                </div>
            )}
        </div>
    );

    return (
        <BookingView
            viewer="helper"
            booking={{
                ...job,
                stages: job.stages.map((s) => ({ key: s.key, label: s.label, at: markedAt.get(s.key) ?? null })),
            }}
            // The helper is the one looking; the page shows them the customer instead
            helper={{ name: null, phoneNumber: null }}
            customer={{
                name: job.customerName,
                phoneNumber: job.customerPhone,
                email: job.customerEmail,
                country: job.customerCountry,
                image: job.customerImage,
            }}
            // Their own position, while the portal shares it for this job
            ownLocation={sharing.job?.bookingId === job.bookingId ? sharing.location : null}
            back={{ href: "/helper/jobs", label: "My jobs" }}
            statusActions={statusActions}
        />
    );
}
