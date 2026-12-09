"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import LocationSharer from "./location-sharer";
import { jobBadgeClass, type Job } from "./helper-jobs";
import { formatWhen, serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// One job: the details, start / finish, and sharing location while it runs
export default function HelperJob({ bookingId }: { bookingId: string }) {
    const [job, setJob] = useState<Job | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const res = await staffApi<{ job: Job }>(`/helper/jobs/${encodeURIComponent(bookingId)}`);
        if (res.error) setError(res.error);
        else if (res.data) setJob(res.data.job);
    }, [bookingId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
        load();
    }, [load]);

    async function act(action: "start" | "complete") {
        if (action === "complete" && !confirm("Mark this job as completed? Do this when you're back at base.")) return;
        setBusy(true);
        setError(null);
        const res = await staffApi(`/helper/jobs/${encodeURIComponent(bookingId)}/${action}`, { method: "POST" });
        setBusy(false);
        if (res.error) return setError(res.error);
        await load();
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

    return (
        <>
            <Link href="/helper/jobs" className={styles.backLink}>← My jobs</Link>
            <div className={styles.pageHead}>
                <h1>{serviceLabel(job.serviceType)} · {job.bookingId}</h1>
                <span className={jobBadgeClass(job.jobStatus)}>{statusLabel(job.jobStatus)}</span>
            </div>
            {error && <p role="alert" className={styles.error}>{error}</p>}

            <div className={styles.grid2}>
                <section className={styles.card}>
                    <h2>Job</h2>
                    <dl className={styles.details}>
                        <dt>Pickup time</dt><dd>{formatWhen(job.dateTime)}</dd>
                        <dt>Leave base</dt><dd>{formatWhen(job.jobStartsAt)}</dd>
                        <dt>Back at base by</dt><dd>{formatWhen(job.expectedEndAt ?? job.plannedEndsAt)}</dd>
                        {job.pickup && <><dt>Pickup</dt><dd>{job.pickup}</dd></>}
                        <dt>Destination</dt><dd>{job.destination}</dd>
                        {job.companionPurpose && <><dt>Purpose</dt><dd>{statusLabel(job.companionPurpose)}</dd></>}
                        {job.vehicleSource && <><dt>Vehicle</dt><dd>{job.vehicleSource === "ours" ? "Ours" : "Customer's"}</dd></>}
                        {job.description && <><dt>Notes</dt><dd>{job.description}</dd></>}
                        {job.completedAt && <><dt>Completed</dt><dd>{formatWhen(job.completedAt)}</dd></>}
                    </dl>
                </section>
                <section className={styles.card}>
                    <h2>Customer</h2>
                    <dl className={styles.details}>
                        <dt>Name</dt><dd>{job.customerName ?? "—"}</dd>
                        <dt>Phone</dt><dd>{job.customerPhone ? <a className={styles.link} href={`tel:${job.customerPhone}`}>{job.customerPhone}</a> : "—"}</dd>
                    </dl>
                </section>
            </div>

            {job.approvalStatus !== "confirmed" && (
                <p className={styles.muted}>This booking isn&apos;t confirmed yet (waiting on the customer). You can start it once it is.</p>
            )}

            {(canStart || running) && (
                <section className={styles.card}>
                    <h2>{running ? "On the job" : "Ready to go"}</h2>
                    {running && <LocationSharer/>}
                    <div className={styles.actions}>
                        {canStart && <button type="button" className={styles.button} disabled={busy} onClick={() => act("start")}>Start job</button>}
                        {running && <button type="button" className={styles.button} disabled={busy} onClick={() => act("complete")}>Complete job</button>}
                    </div>
                </section>
            )}
        </>
    );
}
