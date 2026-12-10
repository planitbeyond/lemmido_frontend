"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authClient } from "../../lib/auth-client";
import { formatMoney } from "../../lib/currency";
import { ArrowLeft, Phone, WhatsApp } from "../landing/icons";
import PayButton from "../pay-button";
import { WHATSAPP_URL } from "../landing/site-header";
import { PhoneIcon } from "./dashboard-icons";
import TrackingMap from "./tracking-map";
import styles from "./booking-details.module.css";

// GET /bookings/mine/:bookingId. Amounts are minor units (paise for INR).
type Booking = {
    bookingId: string;
    serviceType: string;
    companionPurpose: string | null;
    vehicleSource: "ours" | "customer" | null;
    description: string | null;
    pickup: string | null;
    destination: string;
    dateTime: string;
    endsAt: string;
    serviceHrs: string | null;
    jobStatus: "scheduled" | "in_progress" | "running_over" | "completed";
    // The helper's latest step (null before the first) and its label, e.g. "Driver has arrived"
    jobStage: string | null;
    stageLabel: string | null;
    // The service's steps, each with when the helper marked it (null if not yet, or skipped)
    stages: { key: string; label: string; at: string | null }[];
    expectedEndAt: string | null;
    completedAt: string | null;
    overrunAmount: number | null;
    overrunStatus: string;
    approvalMode: "auto" | "admin";
    approvalStatus: string;
    quoteAmount: number | null;
    currency: string;
    payBy: string | null;
    paymentStatus: string;
    denialReason: string | null;
    cancellationReason: string | null;
};

type Details = {
    booking: Booking;
    helper: { name: string | null; phoneNumber: string | null } | null;
    tracking: { token: string } | null;
};

type Live = { lat: number; lng: number; timestamp: number };

// A location older than this means the helper has stopped sharing
const STALE_MS = 2 * 60 * 1000;
// Wait before reconnecting to the live feed after it drops
const RECONNECT_MS = 5000;

const SERVICE_NAMES: Record<string, string> = {
    driver: "Driver",
    companion: "Companion",
    tour_package: "Tour package",
    staycation: "Staycation",
    property: "Property care",
};

const PURPOSES: Record<string, string> = { hospital: "Hospital", bank: "Bank", office: "Office", other: "Other" };

const CLOSED: Record<string, string> = {
    denied: "This booking wasn't accepted",
    declined: "You declined the quote",
    expired: "This booking expired",
    cancelled: "This booking was cancelled",
};

// India time, where every job happens
function formatWhen(iso: string, withDay = true) {
    return new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...(withDay ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : {}),
        hour: "numeric",
        minute: "2-digit",
    });
}

function ago(ms: number) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s ago`;
    return `${Math.round(s / 60)} min ago`;
}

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

// The helper's live location from the realtime service, reconnecting if it drops
function useHelperLocation(token: string | undefined) {
    const [live, setLive] = useState<Live | null>(null);
    const [connected, setConnected] = useState(false);
    useEffect(() => {
        if (!token) return;
        let ws: WebSocket | null = null;
        let retry: ReturnType<typeof setTimeout> | null = null;
        let stopped = false;
        const connect = () => {
            ws = new WebSocket(`${process.env.NEXT_PUBLIC_REALTIME_URL}?token=${encodeURIComponent(token)}`);
            ws.onopen = () => setConnected(true);
            ws.onmessage = (event) => {
                try {
                    const msg = JSON.parse(String(event.data));
                    if (msg.type === "location") setLive({ lat: msg.lat, lng: msg.lng, timestamp: msg.timestamp });
                } catch {
                    // Ignore anything that isn't a location
                }
            };
            ws.onclose = () => {
                setConnected(false);
                if (!stopped) retry = setTimeout(connect, RECONNECT_MS);
            };
        };
        connect();
        return () => {
            stopped = true;
            if (retry) clearTimeout(retry);
            ws?.close();
        };
    }, [token]);
    return { live, connected };
}

// Ticks every few seconds, for "updated 12s ago"
function useNow(intervalMs: number) {
    const [now, setNow] = useState<number | null>(null);
    useEffect(() => {
        const tick = () => setNow(Date.now());
        tick();
        const id = setInterval(tick, intervalMs);
        return () => clearInterval(id);
    }, [intervalMs]);
    return now;
}

type Step = { label: string; detail?: string; state: "done" | "current" | "todo" };

// Booked → confirmed → helper assigned → each step the helper marks (on the way,
// arrived… completed), with when it happened
function timeline(b: Booking, hasHelper: boolean): Step[] {
    const confirmed = b.approvalStatus === "confirmed";
    const current = b.stages.findIndex((s) => s.key === b.jobStage);
    const awaiting =
        b.approvalStatus === "pending_approval" ? "Our team is checking the price"
        : b.approvalStatus === "quoted" ? "Your quote is ready to accept"
        : b.approvalStatus === "accepted" ? "Quote accepted, waiting for payment"
        : undefined;
    const steps: { label: string; detail?: string; done: boolean }[] = [
        { label: "Booked", done: true },
        { label: "Confirmed", detail: confirmed ? "Paid and confirmed" : awaiting, done: confirmed },
        { label: "Helper assigned", detail: hasHelper ? undefined : "A verified helper is assigned once it's confirmed", done: hasHelper },
        ...b.stages.map((s, i) => ({
            label: s.label,
            detail: s.at ? formatWhen(s.at) : i === current + 1 && b.jobStatus === "running_over" ? "Running over time" : undefined,
            done: i <= current,
        })),
    ];
    const firstTodo = steps.findIndex((s) => !s.done);
    return steps.map((s, i) => ({ label: s.label, detail: s.detail, state: s.done ? "done" : i === firstTodo ? "current" : "todo" }));
}

// What the map's status chip says
function mapStatus(b: Booking, hasHelper: boolean, liveFresh: boolean) {
    if (CLOSED[b.approvalStatus]) return CLOSED[b.approvalStatus];
    if (b.jobStatus === "completed") return "Service completed";
    if (b.jobStatus === "running_over") return "Service running over time";
    if (b.jobStatus === "in_progress") {
        const label = b.stageLabel ?? "Service in progress";
        return liveFresh ? `${label} · live` : label;
    }
    if (hasHelper) return liveFresh ? "Your helper is on the way" : "Helper assigned";
    return "Waiting for confirmation";
}

// The booking forms put details that have no fields of their own into the
// description as "Label: value" lines, ahead of the customer's own notes.
// Pull those out so they show as rows; whatever's left is the notes.
const DESCRIPTION_LABELS = ["Booking for", "Name", "Phone", "Pickup landmark", "Drop landmark", "Extras"] as const;
type DescriptionField = (typeof DESCRIPTION_LABELS)[number];

const WHO_FOR: Record<string, string> = { "My Self": "Yourself", "My Parents": "Your parents", "Someone Else": "Someone else" };

function readDescription(description: string | null) {
    const fields: Partial<Record<DescriptionField, string>> = {};
    const notes: string[] = [];
    for (const line of (description ?? "").split("\n")) {
        const label = DESCRIPTION_LABELS.find((l) => line.startsWith(`${l}:`));
        if (label) fields[label] = line.slice(label.length + 1).trim();
        else if (line.trim()) notes.push(line);
    }
    // "Mary Joseph (Female)" → name and gender; "()" when neither was given
    const nameMatch = fields.Name?.match(/^(.*?)\s*(?:\(([^)]*)\))?$/);
    const name = nameMatch?.[1].trim() || null;
    const gender = nameMatch?.[2]?.trim() || null;
    // Only a country code means no number was given
    const phone = fields.Phone && /\d{5,}/.test(fields.Phone.replace(/\s/g, "")) ? fields.Phone : null;
    return {
        whoFor: fields["Booking for"] ? WHO_FOR[fields["Booking for"]] ?? fields["Booking for"] : null,
        name: name ? (gender ? `${name} (${gender})` : name) : null,
        phone,
        pickupLandmark: fields["Pickup landmark"] || null,
        dropLandmark: fields["Drop landmark"] || null,
        extras: fields.Extras || null,
        notes: notes.join("\n"),
    };
}

// The pill on the booking details card
function approvalLabel(b: Booking) {
    switch (b.approvalStatus) {
        case "pending_approval": return "Awaiting approval";
        case "quoted": return "Quote ready";
        case "accepted": return "Quote accepted";
        case "confirmed": return b.jobStatus === "completed" ? "Completed" : "Confirmed";
        default: return CLOSED[b.approvalStatus] ? b.approvalStatus[0].toUpperCase() + b.approvalStatus.slice(1) : b.approvalStatus;
    }
}

export default function BookingDetails({ bookingId }: { bookingId: string }) {
    const { data: session, isPending } = authClient.useSession();
    const [version, setVersion] = useState(0);
    const loaded = useBookingDetails(bookingId, Boolean(session), version);
    const details = loaded && "booking" in loaded ? loaded : null;
    const { live, connected } = useHelperLocation(details?.tracking?.token);
    const now = useNow(10_000);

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
    const service = SERVICE_NAMES[b.serviceType] ?? b.serviceType;
    const role = b.serviceType === "driver" ? "driver" : "companion";
    const liveFresh = live !== null && now !== null && now - live.timestamp < STALE_MS;
    const steps = timeline(b, helper !== null);
    const closed = CLOSED[b.approvalStatus];

    let liveLine: string;
    if (!helper) liveLine = "Live location appears here once your helper is assigned.";
    else if (!tracking) liveLine = b.jobStatus === "completed" ? "This service is complete." : "Live tracking isn't available for this booking.";
    else if (liveFresh && now !== null) liveLine = `Live location · updated ${ago(now - live!.timestamp)}`;
    else if (live && now !== null) liveLine = `Last seen ${ago(now - live.timestamp)}`;
    else liveLine = connected ? `Your ${role} will share their location when they set out.` : "Connecting to live tracking…";
    // The staff card leaves out the waiting message; the map's bar still shows it
    const waitingForLocation = Boolean(helper && tracking && !live);

    const about = readDescription(b.description);
    // Live: the job has started, or it's confirmed and we're inside its booked time
    const happeningNow =
        !closed &&
        b.jobStatus !== "completed" &&
        (b.jobStatus === "in_progress" ||
            b.jobStatus === "running_over" ||
            (b.approvalStatus === "confirmed" && now !== null && now >= Date.parse(b.dateTime) && now <= Date.parse(b.expectedEndAt ?? b.endsAt)));

    return (
        <div className={styles.page}>
            <div className={styles.shell}>
                <section className={styles.mapWrap} aria-label="Live map">
                    <TrackingMap
                        pickup={b.pickup}
                        destination={b.destination}
                        helper={live}
                        status={mapStatus(b, helper !== null, liveFresh)}
                        detail={liveLine}
                        live={happeningNow}
                    />
                </section>

                <Link href="/dashboard" className={styles.back}><ArrowLeft size={12}/> My dashboard</Link>
                <div className={styles.titleRow}>
                    <div>
                        <h1>{service}{b.vehicleSource ? ` · ${b.vehicleSource === "customer" ? "Your car" : "Lemmido vehicle"}` : ""}</h1>
                        <p className={styles.muted}>{formatWhen(b.dateTime)} · Ref {b.bookingId.replace(/^bk_/, "").slice(0, 8).toUpperCase()}</p>
                    </div>
                    <div className={styles.price}>
                        {b.quoteAmount !== null ? formatMoney(b.quoteAmount, b.currency) : "Quote to follow"}
                        <small>{b.paymentStatus === "paid" ? "Paid" : b.paymentStatus === "late" ? "Payment late" : "Not paid yet"}</small>
                        {b.approvalStatus === "accepted" && b.quoteAmount !== null && b.paymentStatus === "unpaid" && (
                            <div className={styles.pay}>
                                <PayButton
                                    bookingId={b.bookingId}
                                    label={`Pay ${formatMoney(b.quoteAmount, b.currency)}`}
                                    className={styles.btnRed}
                                    errorClassName={styles.error}
                                    onSettled={() => setVersion((v) => v + 1)}
                                />
                            </div>
                        )}
                    </div>
                </div>

                {closed && (
                    <p className={styles.closed} role="status">
                        {closed}.{b.denialReason ? ` ${b.denialReason}` : ""}{b.cancellationReason ? ` ${b.cancellationReason}` : ""}
                    </p>
                )}

                <div className={styles.grid}>
                    <div className={styles.stack}>
                        <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="helper-heading">
                            <h2 id="helper-heading">Your {role}</h2>
                            {helper && (
                                <div className={styles.helper}>
                                    <span className={styles.avatar} aria-hidden="true">
                                        {(helper.name ?? "?").split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}
                                    </span>
                                    <div className={styles.helperText}>
                                        <strong>{helper.name ?? "Your helper"}</strong>
                                        {helper.phoneNumber && <span>{helper.phoneNumber}</span>}
                                        <span className={styles.verified}>Verified Lemmido {role}</span>
                                        {!waitingForLocation && (
                                            <span className={liveFresh ? styles.liveOn : styles.muted}>
                                                {liveFresh && <span className={styles.liveDot} aria-hidden="true"/>}
                                                {liveLine}
                                            </span>
                                        )}
                                    </div>
                                    {helper.phoneNumber && (
                                        <a href={`tel:${helper.phoneNumber}`} className={styles.callButton} aria-label={`Call ${helper.name ?? "your helper"}`}>
                                            <Phone size={16}/>
                                        </a>
                                    )}
                                </div>
                            )}
                            {!helper && !closed && (
                                // A blurred stand-in for the helper until one is assigned
                                <div className={`${styles.helper} ${styles.blurred}`} aria-hidden="true">
                                    <span className={styles.avatar}>
                                        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>
                                    </span>
                                    <div className={styles.helperText}>
                                        <strong>Lemmido Helper</strong>
                                        <span>+91 98765 43210</span>
                                    </div>
                                    <span className={styles.callButton}>
                                        <Phone size={16}/>
                                    </span>
                                </div>
                            )}
                        </section>

                        <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="status-heading">
                            <h2 id="status-heading">Progress</h2>
                            <ol className={styles.timeline}>
                                {steps.map((s) => (
                                    <li key={s.label} className={styles[s.state]}>
                                        <span className={styles.dot} aria-hidden="true">
                                            {s.state === "done" && (
                                                <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2 6.5 5 9l5-6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                            )}
                                        </span>
                                        <div>
                                            <strong>{s.label}</strong>
                                            {s.detail && <span>{s.detail}</span>}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    </div>

                    <div className={styles.stack}>
                        {(about.name || about.whoFor) && (
                            <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="service-for-heading">
                                <div>
                                    <p className={styles.eyebrow}>Service for</p>
                                    <h2 id="service-for-heading" className={styles.personName}>{about.name ?? "Not given"}</h2>
                                    {about.whoFor && <p className={styles.subhead}>{about.whoFor}</p>}
                                </div>
                                {about.phone && (
                                    <ul className={styles.contactList}>
                                        <li>
                                            <PhoneIcon size={18}/>
                                            <a href={`tel:${about.phone.replace(/\s/g, "")}`}>{about.phone}</a>
                                        </li>
                                    </ul>
                                )}
                            </section>
                        )}

                        <section className={styles.darkCard} aria-labelledby="details-heading">
                            <div className={styles.darkHead}>
                                <h2 id="details-heading">Booking details</h2>
                                <span className={styles.goldPill}>{approvalLabel(b)}</span>
                            </div>
                            <dl className={styles.details}>
                                <div><dt>Pickup</dt><dd>{b.pickup ?? "—"}</dd></div>
                                {about.pickupLandmark && <div><dt>Pickup landmark</dt><dd>{about.pickupLandmark}</dd></div>}
                                <div><dt>Destination</dt><dd>{b.destination}</dd></div>
                                {about.dropLandmark && <div><dt>Drop landmark</dt><dd>{about.dropLandmark}</dd></div>}
                                <div><dt>Date &amp; time</dt><dd>{formatWhen(b.dateTime)}</dd></div>
                                <div><dt>Ends around</dt><dd>{formatWhen(b.expectedEndAt ?? b.endsAt)}</dd></div>
                                {b.serviceHrs && Number(b.serviceHrs) > 0 && (
                                    <div><dt>{b.serviceType === "driver" ? "Waiting time" : "Service hours"}</dt><dd>{Number(b.serviceHrs)} h</dd></div>
                                )}
                                {b.companionPurpose && <div><dt>Where to</dt><dd>{PURPOSES[b.companionPurpose] ?? b.companionPurpose}</dd></div>}
                                {about.extras && <div><dt>Extras</dt><dd>{about.extras}</dd></div>}
                                <div><dt>Price</dt><dd>{b.quoteAmount !== null ? formatMoney(b.quoteAmount, b.currency) : "Quote to follow"}</dd></div>
                                {b.payBy && b.paymentStatus !== "paid" && <div><dt>Pay by</dt><dd className={styles.warn}>{formatWhen(b.payBy)}</dd></div>}
                                {b.overrunAmount !== null && b.overrunStatus !== "none" && (
                                    <div><dt>Extra time</dt><dd>{formatMoney(b.overrunAmount, b.currency)} ({b.overrunStatus})</dd></div>
                                )}
                            </dl>
                            {about.notes && (
                                <div className={styles.notes}>
                                    <h3>Notes</h3>
                                    <p>{about.notes}</p>
                                </div>
                            )}
                        </section>

                        <section className={`${styles.card} ${styles.help}`}>
                            <h2>Need help with this booking?</h2>
                            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={styles.btnRed}>
                                <WhatsApp size={16}/> WhatsApp Us
                            </a>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
}
