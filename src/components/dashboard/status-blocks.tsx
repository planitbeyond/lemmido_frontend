import type { ReactNode } from "react";
import styles from "./status-blocks.module.css";

// Two blocks for a booking, the same for the customer, the helper and admins:
//  - Booking status: how the booking got (or didn't get) confirmed.
//      Admin approval: Request submitted → Quote sent → Helper assigned → Confirmed (customer
//                      paid), or Not accepted / Quote declined / Expired
//      Auto approval:  Booked → Paid, or Expired
//      Then, if it happened: Cancelled, Refunded / No refund
//    Each step reads three ways: done in the past tense ("Paid"), current as what's
//    happening or who needs to act ("Payment due" to the customer, "Awaiting payment"
//    to staff), and upcoming as a plain noun ("Payment"). The icon shows which.
//  - Live progress: the helper's steps on the day, from "Helper on the way" to
//    "Back to base". Only the steps the service has show (no trip back on an
//    airport transfer, "In service" only where the helper stays with them).

export type StatusViewer = "customer" | "helper" | "admin";

export type StatusBooking = {
    approvalMode?: string | null;
    approvalStatus: string;
    paymentStatus?: string | null;
    createdAt?: string | null;
    cancelledAt?: string | null;
    cancellationReason?: string | null;
    denialReason?: string | null;
    // Money going back to the customer: "refunded" (sent back), "returned" (never taken)
    // or "due" (owed, not sent yet)
    refund?: "refunded" | "returned" | "due" | null;
    jobStatus: string;
    jobStage: string | null;
    completedAt?: string | null;
    // The service's steps, each with when the helper marked it
    stages: { key: string; label: string; at: string | null }[];
};

type State = "done" | "current" | "todo" | "stopped";
type Step = { key: string; label: string; detail?: string | null; state: State };
// `label`: once done (or stopped). `current` / `upcoming`: before that; each falls
// back to the next (current → upcoming → label).
type StepInput = {
    key: string;
    label: string;
    current?: string;
    upcoming?: string;
    detail?: string | null;
    done?: boolean;
    stopped?: boolean;
};

// India time, where every job happens
function when(iso: string | null | undefined) {
    if (!iso) return null;
    return new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
    });
}

// Done and stopped steps keep their state; the first open one is "current", the rest
// "todo". A closed booking has nothing current before its end, except a refund still
// on its way.
function withCurrent(steps: StepInput[], closed: boolean): Step[] {
    let currentSet = false;
    return steps.map(({ current, upcoming, ...s }) => {
        if (s.stopped) return { ...s, state: "stopped" as const };
        if (s.done) return { ...s, state: "done" as const };
        if (!currentSet && (!closed || s.key === "refunded")) {
            currentSet = true;
            return { ...s, label: current ?? upcoming ?? s.label, state: "current" as const };
        }
        return { ...s, label: upcoming ?? s.label, state: "todo" as const };
    });
}

const QUOTE_SENT = ["quoted", "accepted", "confirmed", "declined"];

export function bookingStatusSteps(b: StatusBooking, hasHelper: boolean, viewer: StatusViewer): Step[] {
    const s = b.approvalStatus;
    const you = viewer === "customer";
    const paid = s === "confirmed" || b.paymentStatus === "paid";
    const steps: StepInput[] = [
        // A booking that needs pricing first is only a request until it's confirmed
        { key: "booked", label: b.approvalMode === "admin" ? "Request submitted" : "Booked", detail: when(b.createdAt), done: true },
    ];

    if (b.approvalMode === "admin") {
        if (s === "denied") {
            steps.push({ key: "rejected", label: you ? "Request declined" : "Not accepted", detail: b.denialReason, stopped: true });
        } else {
            const quoted = QUOTE_SENT.includes(s);
            steps.push({
                key: "approved",
                label: "Quote sent",
                current: you ? "Preparing your quote" : "Needs a quote",
                upcoming: "Quote",
                done: quoted,
            });
            if (s === "declined") {
                steps.push({ key: "declined", label: "Quote declined", detail: you ? "You declined the quote" : "The customer declined the quote", stopped: true });
            } else {
                steps.push({
                    key: "helper",
                    label: "Helper assigned",
                    current: you ? "Assigning a helper" : "Needs a helper",
                    upcoming: "Helper",
                    done: hasHelper && quoted,
                });
                steps.push({
                    key: "confirmed",
                    label: "Confirmed",
                    current: !you ? "Awaiting customer" : s === "quoted" ? "Review your quote" : s === "accepted" ? "Payment due" : undefined,
                    upcoming: "Confirmation",
                    detail: paid
                        ? you ? "You paid" : "Customer paid"
                        : s === "quoted" ? (you ? "Accept the quote and pay to confirm" : "Waiting for the customer to accept the quote")
                        : s === "accepted" && !you ? "Quote accepted, waiting for payment"
                        : null,
                    done: paid && s !== "expired",
                });
            }
        }
    } else {
        steps.push({
            key: "paid",
            label: "Paid",
            current: you ? "Payment due" : "Awaiting payment",
            upcoming: "Payment",
            done: paid && s !== "expired",
        });
    }

    if (s === "expired") steps.push({ key: "expired", label: "Expired", detail: "Not paid in time, or no helper was free", stopped: true });
    if (s === "cancelled") {
        steps.push({ key: "cancelled", label: "Cancelled", detail: [when(b.cancelledAt), b.cancellationReason].filter(Boolean).join(" · ") || null, stopped: true });
    }
    if (b.refund === "returned" || b.refund === "refunded") {
        steps.push({ key: "refunded", label: "Refunded", detail: you ? "The money goes back to your account" : "Money returned to the customer", done: true });
    } else if (b.refund === "due") {
        steps.push({ key: "refunded", label: "Refunded", current: "Refund in progress", detail: you ? "Processed automatically" : "Retried automatically" });
    } else if (s === "cancelled" && b.paymentStatus === "paid") {
        // Paid, cancelled, and nothing going back: cancelled within 48 hours of the service
        steps.push({ key: "refunded", label: "No refund", detail: "Cancelled within 48 hours of the service", stopped: true });
    }

    return withCurrent(steps, ["denied", "declined", "expired", "cancelled"].includes(s));
}

// The helper's steps, in plain words
const LIVE_LABELS: Record<string, string> = {
    on_the_way: "Helper on the way",
    arrived: "Picking up",
    picked_up: "Trip to destination",
    at_destination: "In service",
    work_started: "In service",
    work_done: "Service finished",
    heading_back: "Trip back",
    dropped_off: "Dropping",
    completed: "Back to base",
};

export function liveProgressSteps(b: StatusBooking): Step[] {
    const reached = b.stages.findIndex((s) => s.key === b.jobStage);
    const completed = b.jobStatus === "completed";
    // A property has no pickup: "arrived" is arriving at the property
    const property = b.stages.some((s) => s.key === "work_started");
    return b.stages.map((stage, i) => {
        const at = stage.at ?? (stage.key === "completed" ? b.completedAt ?? null : null);
        const done = completed || i <= reached;
        const label = stage.key === "arrived" && property ? "At the property" : LIVE_LABELS[stage.key] ?? stage.label;
        const current = !completed && i === reached + 1;
        return {
            key: stage.key,
            label,
            detail: at ? when(at) : done ? "Skipped" : current && b.jobStatus === "running_over" ? "Running over time" : null,
            state: done ? "done" : current ? "current" : "todo",
        };
    });
}

function Timeline({ steps }: { steps: Step[] }) {
    return (
        <ol className={styles.timeline}>
            {steps.map((s) => (
                <li key={s.key} className={styles[s.state]} aria-current={s.state === "current" ? "step" : undefined}>
                    <span className={styles.dot} aria-hidden="true">
                        {s.state === "done" && (
                            <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2 6.5 5 9l5-6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        )}
                        {s.state === "stopped" && (
                            <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2 2 8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg>
                        )}
                    </span>
                    <div>
                        <strong>{s.label}</strong>
                        {s.detail && <span>{s.detail}</span>}
                    </div>
                </li>
            ))}
        </ol>
    );
}

type BlockProps = {
    booking: StatusBooking;
    // The card's look comes from the page it's on
    cardClassName: string;
    titleClassName?: string;
    idPrefix?: string;
};

export function BookingStatusBlock({ booking, hasHelper, viewer, cardClassName, titleClassName, idPrefix = "" }: BlockProps & { hasHelper: boolean; viewer: StatusViewer }) {
    const id = `${idPrefix}booking-status-heading`;
    return (
        <section className={cardClassName} aria-labelledby={id}>
            <h2 id={id} className={titleClassName}>Booking status</h2>
            <Timeline steps={bookingStatusSteps(booking, hasHelper, viewer)}/>
        </section>
    );
}

// `children`: under the steps, e.g. the helper's buttons for marking the next one
export function LiveProgressBlock({ booking, cardClassName, titleClassName, idPrefix = "", children }: BlockProps & { children?: ReactNode }) {
    const id = `${idPrefix}live-progress-heading`;
    const live = booking.jobStatus === "in_progress" || booking.jobStatus === "running_over";
    return (
        <section className={cardClassName} aria-labelledby={id}>
            <h2 id={id} className={titleClassName}>
                {live && <span className={styles.liveDot} aria-hidden="true"/>}
                Live progress
            </h2>
            {booking.stages.length > 0 ? <Timeline steps={liveProgressSteps(booking)}/> : <p className={styles.muted}>No steps for this service.</p>}
            {children}
        </section>
    );
}
