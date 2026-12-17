"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// One job from GET /helper/jobs
export type Job = {
    bookingId: string;
    serviceType: string;
    companionPurpose: string | null;
    vehicleSource: string | null;
    roundTrip?: boolean;
    airportDirection?: string | null;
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
    approvalMode?: string | null;
    createdAt?: string | null;
    jobStatus: string;
    // The latest step marked (null before the first), its label, and the service's steps
    jobStage: string | null;
    stageLabel: string | null;
    stages: JobStage[];
    // When each step was marked (only on GET /helper/jobs/:id)
    events?: { stage: string; at: string }[];
    customerName: string | null;
    customerPhone: string | null;
    customerEmail: string | null;
    // ISO country code, e.g. "IN"
    customerCountry: string | null;
    customerImage: string | null;
    // Where the job ends (only on GET /helper/jobs/:id), for navigating back to base
    base?: { lat: number; lng: number } | null;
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
                            <Link href={`/helper/jobs/${job.bookingId}`} className={styles.jobRow}>
                                <JobDate job={job}/>
                                <span className={styles.jobBody}>
                                    <span className={styles.jobHead}>
                                        <span className={styles.rowTitle}>
                                            {serviceLabel(job.serviceType)} · {job.customerName ?? "Customer"}
                                        </span>
                                        <span className={jobBadgeClass(job.jobStatus)}>
                                            {job.approvalStatus !== "confirmed" ? statusLabel(job.approvalStatus) : job.stageLabel ?? statusLabel(job.jobStatus)}
                                        </span>
                                    </span>
                                    <span className={styles.jobTimes}>
                                        <span className={styles.jobTime}>
                                            <ClockIcon/> Pickup <strong>{timeOf(job.dateTime)}</strong>
                                        </span>
                                        {job.jobStatus === "scheduled" && job.jobStartsAt !== job.dateTime && (
                                            <span className={styles.jobTimeSoft}>Leave base {timeOf(job.jobStartsAt)}</span>
                                        )}
                                    </span>
                                    <span className={styles.rowMeta}>
                                        {job.pickup ? `${job.pickup} → ` : ""}{job.destination}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

// Every job happens in India, so dates and times are shown in India time
const IST = "Asia/Kolkata";

function timeOf(iso: string) {
    return new Date(iso).toLocaleTimeString("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit" }).toUpperCase();
}

// The day as YYYY-MM-DD in India, for counting days between dates
function dayKey(time: number) {
    return new Date(time).toLocaleDateString("en-CA", { timeZone: IST });
}

// "Today", "Tomorrow", "In 3 days", "Yesterday", "2 days ago"
function relativeDay(iso: string) {
    const days = Math.round((Date.parse(dayKey(Date.parse(iso))) - Date.parse(dayKey(Date.now()))) / 86_400_000);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days === -1) return "Yesterday";
    return days > 1 ? `In ${days} days` : `${-days} days ago`;
}

// A calendar tile: month, day and weekday of the pickup, with how far off it is
function JobDate({ job }: { job: Job }) {
    const at = new Date(job.dateTime);
    const part = (options: Intl.DateTimeFormatOptions) => at.toLocaleDateString("en-IN", { timeZone: IST, ...options });
    const when = relativeDay(job.dateTime);
    const soon = when === "Today" || when === "Tomorrow";
    return (
        <span className={styles.dateTile} aria-label={part({ weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
            <span className={styles.dateMonth} aria-hidden="true">{part({ month: "short" })}</span>
            <span className={styles.dateDay} aria-hidden="true">{part({ day: "numeric" })}</span>
            <span className={styles.dateWeekday} aria-hidden="true">{part({ weekday: "short" })}</span>
            {job.jobStatus !== "completed" && (
                <span className={soon ? `${styles.dateWhen} ${styles.dateWhenSoon}` : styles.dateWhen}>{when}</span>
            )}
        </span>
    );
}

function ClockIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5"/>
            <path d="M8 4.5V8l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
    );
}
