"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import LocationSharer from "./location-sharer";
import { jobBadgeClass, type Job } from "./helper-jobs";
import { formatWhen, serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// One job: the details, its steps (marked one by one as the job goes), and sharing
// location while it runs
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

    // Marks a step. Finishing asks first: it ends the job and works out any extra time.
    async function mark(stage: string) {
        if (stage === "completed" && !confirm("Finish this job? Do this when you're back at base.")) return;
        setBusy(true);
        setError(null);
        const res = await staffApi<{ job: Job }>(`/helper/jobs/${encodeURIComponent(bookingId)}/stage`, { method: "POST", body: { stage } });
        setBusy(false);
        if (res.error) return setError(res.error);
        if (res.data?.job) setJob(res.data.job);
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

    return (
        <>
            <Link href="/helper/jobs" className={styles.backLink}>← My jobs</Link>
            <div className={styles.pageHead}>
                <h1>{serviceLabel(job.serviceType)} · {job.bookingId}</h1>
                <span className={jobBadgeClass(job.jobStatus)}>
                    {job.jobStatus === "running_over" ? statusLabel(job.jobStatus) : job.stageLabel ?? statusLabel(job.jobStatus)}
                </span>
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

            {job.approvalStatus === "confirmed" && (
                <section className={styles.card} aria-labelledby="steps-heading">
                    <h2 id="steps-heading">{running ? "On the job" : canStart ? "Ready to go" : "Job steps"}</h2>
                    {running && <LocationSharer/>}
                    <ol className={styles.steps}>
                        {job.stages.map((s, i) => (
                            <li key={s.key} className={i <= current ? styles.stepDone : i === current + 1 ? styles.stepNext : undefined}>
                                <span>{s.label}</span>
                                {markedAt.has(s.key) ? (
                                    <time dateTime={markedAt.get(s.key)}>{formatWhen(markedAt.get(s.key)!)}</time>
                                ) : i <= current ? <span className={styles.muted}>Skipped</span> : null}
                            </li>
                        ))}
                    </ol>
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
                </section>
            )}
        </>
    );
}
