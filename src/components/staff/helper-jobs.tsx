"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatWhen, serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// One job from GET /helper/jobs
export type Job = {
    bookingId: string;
    serviceType: string;
    companionPurpose: string | null;
    vehicleSource: string | null;
    description: string | null;
    pickup: string | null;
    destination: string;
    dateTime: string;
    jobStartsAt: string;
    endsAt: string;
    plannedEndsAt: string;
    expectedEndAt: string | null;
    completedAt: string | null;
    serviceHrs: string | null;
    approvalStatus: string;
    jobStatus: string;
    // The latest step marked (null before the first), its label, and the service's steps
    jobStage: string | null;
    stageLabel: string | null;
    stages: JobStage[];
    // When each step was marked (only on GET /helper/jobs/:id)
    events?: { stage: string; at: string }[];
    customerName: string | null;
    customerPhone: string | null;
};

// One step of a job: `label` is what the customer sees, `action` the helper's button
export type JobStage = { key: string; label: string; action: string };

export function jobBadgeClass(jobStatus: string) {
    if (jobStatus === "completed") return `${styles.badge} ${styles.badgeOk}`;
    if (jobStatus === "running_over") return `${styles.badge} ${styles.badgeWarn}`;
    return styles.badge;
}

// The helper's home: jobs in progress first, then upcoming, then finished ones
export default function HelperJobs() {
    const [jobs, setJobs] = useState<Job[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        staffApi<{ jobs: Job[] }>("/helper/jobs", { signal: controller.signal }).then((res) => {
            if (controller.signal.aborted) return;
            if (res.error) setError(res.error);
            else if (res.data) setJobs(res.data.jobs);
        });
        return () => controller.abort();
    }, []);

    const active = jobs?.filter((j) => j.jobStatus === "in_progress" || j.jobStatus === "running_over") ?? [];
    const upcoming = jobs?.filter((j) => j.jobStatus === "scheduled") ?? [];
    const done = jobs?.filter((j) => j.jobStatus === "completed").reverse() ?? [];

    return (
        <>
            <div className={styles.pageHead}>
                <h1>My jobs</h1>
            </div>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            {!jobs && !error && <p className={styles.muted}>Loading your jobs…</p>}
            {jobs && (
                <>
                    {active.length > 0 && <JobList title="In progress" jobs={active}/>}
                    <JobList title="Upcoming" jobs={upcoming} empty="No upcoming jobs."/>
                    {done.length > 0 && <JobList title="Completed" jobs={done}/>}
                </>
            )}
        </>
    );
}

function JobList({ title, jobs, empty }: { title: string; jobs: Job[]; empty?: string }) {
    return (
        <section className={styles.card}>
            <h2>{title}</h2>
            {jobs.length === 0 ? (
                <p className={styles.muted}>{empty}</p>
            ) : (
                <ul className={styles.rows}>
                    {jobs.map((job) => (
                        <li key={job.bookingId}>
                            <Link href={`/helper/jobs/${job.bookingId}`} className={styles.row}>
                                <span className={styles.rowTitle}>
                                    {serviceLabel(job.serviceType)} · {job.customerName ?? "Customer"}
                                </span>
                                <span className={jobBadgeClass(job.jobStatus)}>
                                    {job.approvalStatus !== "confirmed" ? statusLabel(job.approvalStatus) : job.stageLabel ?? statusLabel(job.jobStatus)}
                                </span>
                                <span className={styles.rowMeta}>
                                    {formatWhen(job.dateTime)} · {job.pickup ? `${job.pickup} → ` : ""}{job.destination}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
