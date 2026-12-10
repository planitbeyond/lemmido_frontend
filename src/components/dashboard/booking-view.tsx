"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { formatMoney } from "../../lib/currency";
import { ArrowLeft, Phone, WhatsApp } from "../landing/icons";
import { WHATSAPP_URL } from "../landing/site-header";
import { PhoneIcon } from "./dashboard-icons";
import TrackingMap, { type Heading } from "./tracking-map";
import styles from "./booking-details.module.css";

// The booking page the customer sees, also used by the helper and admin portals so all
// three look at a job the same way: the map, the people, the progress and the details.
// Only the helper changes the job's progress (their buttons come in as `statusActions`);
// the customer and admins just watch it.

export type Viewer = "customer" | "helper" | "admin";

// A booking as the page shows it. Amounts are minor units (paise for INR). The helper's
// job has no price fields, so those are optional and the price is left out for them.
export type ViewBooking = {
    bookingId: string;
    serviceType: string;
    companionPurpose: string | null;
    vehicleSource: string | null;
    description: string | null;
    pickup: string | null;
    destination: string;
    dateTime: string;
    // When the helper leaves base (staff only; the customer's API doesn't send it)
    jobStartsAt?: string;
    endsAt: string;
    serviceHrs: string | null;
    jobStatus: string;
    // The helper's latest step (null before the first) and its label, e.g. "Driver has arrived"
    jobStage: string | null;
    stageLabel: string | null;
    // The service's steps, each with when the helper marked it (null if not yet, or skipped)
    stages: { key: string; label: string; at: string | null }[];
    expectedEndAt: string | null;
    completedAt: string | null;
    approvalStatus: string;
    overrunAmount?: number | null;
    overrunStatus?: string;
    quoteAmount?: number | null;
    currency?: string;
    payBy?: string | null;
    paymentStatus?: string;
    denialReason?: string | null;
    cancellationReason?: string | null;
};

export type Person = { name: string | null; phoneNumber: string | null; email?: string | null };

export type Live = { lat: number; lng: number; timestamp: number };

type Props = {
    viewer: Viewer;
    booking: ViewBooking;
    helper: Person | null;
    // Who booked it: shown to the helper and admins
    customer?: Person | null;
    // Lets the customer or an admin watch the helper's live location
    trackingToken?: string | null;
    // The helper's own location, while they share it from this page
    ownLocation?: Live | null;
    back: { href: string; label: string };
    // Next to the price, e.g. the customer's Pay button
    priceAction?: ReactNode;
    // In the progress card: the helper's buttons for the next step
    statusActions?: ReactNode;
    // Under the page, e.g. the admin's approve / assign / cancel forms
    children?: ReactNode;
};

// A location older than this means the helper has stopped sharing
const STALE_MS = 2 * 60 * 1000;
// Wait before reconnecting to the live feed after it drops
const RECONNECT_MS = 5000;

const SERVICE_NAMES: Record<string, string> = {
    driver: "Driver",
    companion: "Companion",
    airport_transfer: "Airport transfer",
    tour_package: "Tour package",
    staycation: "Staycation",
    property: "Property care",
};

const PURPOSES: Record<string, string> = { hospital: "Hospital", bank: "Bank", office: "Office", other: "Other" };

function closedText(status: string, viewer: Viewer): string | undefined {
    switch (status) {
        case "denied": return "This booking wasn't accepted";
        case "declined": return viewer === "customer" ? "You declined the quote" : "The customer declined the quote";
        case "expired": return "This booking expired";
        case "cancelled": return "This booking was cancelled";
        default: return undefined;
    }
}

// India time, where every job happens
export function formatWhen(iso: string, withDay = true) {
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

function initials(name: string | null) {
    return (name ?? "?").split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

// The helper's live location from the realtime service, reconnecting if it drops
function useHelperLocation(token: string | null | undefined) {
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

// What the "Confirmed" step says while the booking waits on someone
function awaitingText(status: string, viewer: Viewer) {
    const customer = viewer === "customer";
    switch (status) {
        case "awaiting_payment": return customer ? "Waiting for payment" : "Waiting for the customer to pay";
        case "pending_approval": return customer ? "Our team is checking the price" : "Waiting for an admin to price it";
        case "quoted": return customer ? "Your quote is ready to accept" : "Quote sent to the customer";
        case "accepted": return "Quote accepted, waiting for payment";
        default: return undefined;
    }
}

// Booked → confirmed → helper assigned → each step the helper marks (on the way,
// arrived… completed), with when it happened
function timeline(b: ViewBooking, hasHelper: boolean, viewer: Viewer): Step[] {
    const confirmed = b.approvalStatus === "confirmed";
    const current = b.stages.findIndex((s) => s.key === b.jobStage);
    const steps: { label: string; detail?: string; done: boolean }[] = [
        { label: "Booked", done: true },
        { label: "Confirmed", detail: confirmed ? "Paid and confirmed" : awaitingText(b.approvalStatus, viewer), done: confirmed },
        { label: "Helper assigned", detail: hasHelper ? undefined : "A verified helper is assigned once it's confirmed", done: hasHelper },
        ...b.stages.map((s, i) => ({
            label: s.label,
            detail: s.at
                ? formatWhen(s.at)
                : i <= current ? "Skipped"
                : i === current + 1 && b.jobStatus === "running_over" ? "Running over time"
                : undefined,
            done: i <= current,
        })),
    ];
    const firstTodo = steps.findIndex((s) => !s.done);
    return steps.map((s, i) => ({ label: s.label, detail: s.detail, state: s.done ? "done" : i === firstTodo ? "current" : "todo" }));
}

// Where the helper is heading at their current step, for the map's live route:
// to the pickup when setting out (or the property, which has no pickup), on to the
// destination once they've set off with the customer, and back to the pickup on
// the way home. Nowhere while they're at a stop, or once the job is over.
function liveTarget(b: ViewBooking, closed: boolean): Heading {
    if (closed || b.jobStatus === "completed") return null;
    const toPickup: Heading = b.pickup ? { to: "pickup", label: "to pickup" } : { to: "destination", label: "to destination" };
    switch (b.jobStage) {
        case null:
        case "on_the_way":
            return toPickup;
        case "picked_up":
            return { to: "destination", label: "to destination" };
        case "heading_back":
            return b.pickup ? { to: "pickup", label: "to home" } : null;
        default:
            return null;
    }
}

// Where the helper's next stop is, for their "Start navigation" button: like the live
// route, but also while they wait at a stop, pointing at where they go next
function nextStop(b: ViewBooking, closed: boolean): { address: string; label: string } | null {
    if (closed || b.jobStatus === "completed") return null;
    const pickup = b.pickup ? { address: b.pickup, label: "pickup" } : null;
    const destination = { address: b.destination, label: "destination" };
    // Driver and companion jobs come back; airport transfers and property jobs don't
    const comesBack = b.stages.some((s) => s.key === "heading_back");
    switch (b.jobStage) {
        case null:
        case "on_the_way":
            return pickup ?? destination;
        case "arrived":
            // At the property there's nowhere further to go
            return pickup ? destination : null;
        case "picked_up":
            return destination;
        case "at_destination":
        case "heading_back":
            return comesBack && b.pickup ? { address: b.pickup, label: "home" } : null;
        default:
            return null;
    }
}

// Google Maps' universal link for driving directions: on a phone it opens the Google
// Maps app straight into turn-by-turn navigation from where they are
function navigationUrl(address: string) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}&travelmode=driving&dir_action=navigate`;
}

// What the map's status chip says
function mapStatus(b: ViewBooking, hasHelper: boolean, liveFresh: boolean, viewer: Viewer) {
    const closed = closedText(b.approvalStatus, viewer);
    if (closed) return closed;
    if (b.jobStatus === "completed") return "Service completed";
    if (b.jobStatus === "running_over") return "Service running over time";
    if (b.jobStatus === "in_progress") {
        const label = b.stageLabel ?? "Service in progress";
        return liveFresh ? `${label} · live` : label;
    }
    if (hasHelper) {
        if (viewer === "helper") return "Assigned to you";
        return liveFresh ? `${viewer === "customer" ? "Your helper" : "The helper"} is on the way` : "Helper assigned";
    }
    return "Waiting for confirmation";
}

// The booking forms put details that have no fields of their own into the
// description as "Label: value" lines, ahead of the customer's own notes.
// Pull those out so they show as rows; whatever's left is the notes.
const DESCRIPTION_LABELS = ["Booking for", "Name", "Phone", "Pickup landmark", "Drop landmark", "Extras"] as const;
type DescriptionField = (typeof DESCRIPTION_LABELS)[number];

const WHO_FOR: Record<Viewer, Record<string, string>> = {
    customer: { "My Self": "Yourself", "My Parents": "Your parents", "Someone Else": "Someone else" },
    helper: { "My Self": "The customer", "My Parents": "The customer's parents", "Someone Else": "Someone else" },
    admin: { "My Self": "The customer", "My Parents": "The customer's parents", "Someone Else": "Someone else" },
};

function readDescription(description: string | null, viewer: Viewer) {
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
    const whoFor = fields["Booking for"];
    return {
        whoFor: whoFor ? WHO_FOR[viewer][whoFor] ?? whoFor : null,
        name: name ? (gender ? `${name} (${gender})` : name) : null,
        phone,
        pickupLandmark: fields["Pickup landmark"] || null,
        dropLandmark: fields["Drop landmark"] || null,
        extras: fields.Extras || null,
        notes: notes.join("\n"),
    };
}

// The pill on the booking details card
function approvalLabel(b: ViewBooking) {
    switch (b.approvalStatus) {
        case "awaiting_payment": return "Payment pending";
        case "pending_approval": return "Awaiting approval";
        case "quoted": return "Quote ready";
        case "accepted": return "Quote accepted";
        case "confirmed": return b.jobStatus === "completed" ? "Completed" : "Confirmed";
        default: return b.approvalStatus[0].toUpperCase() + b.approvalStatus.slice(1).replace(/_/g, " ");
    }
}

function paymentText(status: string | undefined) {
    return status === "paid" ? "Paid" : status === "late" ? "Payment late" : "Not paid yet";
}

// Every job happens in India, so dates and times are shown in India time
const IST = "Asia/Kolkata";

function timeOf(iso: string) {
    return new Date(iso).toLocaleTimeString("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit" }).toUpperCase();
}

// The day as YYYY-MM-DD in India, for comparing and counting days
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

// When the job happens: a calendar tile for the day, then pickup, leaving base (staff)
// and the end, like the helper's job list
function Schedule({ booking: b, viewer, closed }: { booking: ViewBooking; viewer: Viewer; closed: boolean }) {
    const at = new Date(b.dateTime);
    const part = (options: Intl.DateTimeFormatOptions) => at.toLocaleDateString("en-IN", { timeZone: IST, ...options });
    const when = relativeDay(b.dateTime);
    const soon = when === "Today" || when === "Tomorrow";
    const end = b.expectedEndAt ?? b.endsAt;
    // A job ending on a later day (overnight or several days) says which day
    const endText = dayKey(Date.parse(end)) === dayKey(at.getTime()) ? timeOf(end) : formatWhen(end);
    const leaveBase = viewer !== "customer" && b.jobStartsAt && b.jobStartsAt !== b.dateTime ? b.jobStartsAt : null;
    const showWhen = !closed && b.jobStatus !== "completed";

    return (
        <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="schedule-heading">
            <div className={styles.scheduleHead}>
                <h2 id="schedule-heading">Schedule</h2>
                {showWhen && <span className={soon ? `${styles.whenChip} ${styles.whenSoon}` : styles.whenChip}>{when}</span>}
            </div>
            <div className={styles.schedule}>
                <span className={styles.dateTile} aria-label={part({ weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
                    <span className={styles.dateMonth} aria-hidden="true">{part({ month: "short" })}</span>
                    <span className={styles.dateDay} aria-hidden="true">{part({ day: "numeric" })}</span>
                    <span className={styles.dateWeekday} aria-hidden="true">{part({ weekday: "short" })}</span>
                </span>
                <dl className={styles.times}>
                    {leaveBase && (
                        <div><dt>Leave base</dt><dd>{timeOf(leaveBase)}</dd></div>
                    )}
                    <div className={styles.timeMain}><dt>Pickup</dt><dd>{timeOf(b.dateTime)}</dd></div>
                    <div><dt>{b.completedAt ? "Ended" : "Ends around"}</dt><dd>{b.completedAt ? formatWhen(b.completedAt) : endText}</dd></div>
                </dl>
            </div>
        </section>
    );
}

// A person with a call button: the helper, or for staff the customer too
function PersonRow({ person, title, subtitle, extra }: { person: Person; title: string; subtitle?: string; extra?: ReactNode }) {
    return (
        <div className={styles.helper}>
            <span className={styles.avatar} aria-hidden="true">{initials(person.name)}</span>
            <div className={styles.helperText}>
                <strong>{person.name ?? title}</strong>
                {person.phoneNumber && <span>{person.phoneNumber}</span>}
                {person.email && <span>{person.email}</span>}
                {subtitle && <span className={styles.verified}>{subtitle}</span>}
                {extra}
            </div>
            {person.phoneNumber && (
                <a href={`tel:${person.phoneNumber}`} className={styles.callButton} aria-label={`Call ${person.name ?? title}`}>
                    <Phone size={16}/>
                </a>
            )}
        </div>
    );
}

export default function BookingView({
    viewer,
    booking: b,
    helper,
    customer,
    trackingToken,
    ownLocation,
    back,
    priceAction,
    statusActions,
    children,
}: Props) {
    const watched = useHelperLocation(viewer === "helper" ? null : trackingToken);
    const now = useNow(10_000);

    // The helper sees themselves on the map while sharing; everyone else watches the feed
    const live = viewer === "helper" ? ownLocation ?? null : watched.live;
    const service = SERVICE_NAMES[b.serviceType] ?? b.serviceType;
    const role = b.serviceType === "driver" ? "driver" : "companion";
    const liveFresh = live !== null && now !== null && now - live.timestamp < STALE_MS;
    const steps = timeline(b, helper !== null, viewer);
    const closed = closedText(b.approvalStatus, viewer);
    const showPrice = viewer !== "helper";

    let liveLine: string;
    if (viewer === "helper") {
        liveLine = liveFresh ? "Sharing your live location" : b.jobStatus === "completed" ? "This job is complete." : "Your location is shared automatically from an hour before you leave base.";
    } else if (!helper) liveLine = `Live location appears here once ${viewer === "customer" ? "your" : "a"} helper is assigned.`;
    else if (!trackingToken) liveLine = b.jobStatus === "completed" ? "This service is complete." : "Live tracking isn't available for this booking.";
    else if (liveFresh && now !== null) liveLine = `Live location · updated ${ago(now - live!.timestamp)}`;
    else if (live && now !== null) liveLine = `Last seen ${ago(now - live.timestamp)}`;
    else liveLine = watched.connected
        ? `${viewer === "customer" ? `Your ${role}` : "The helper"} will share their location when they set out.`
        : "Connecting to live tracking…";
    // The helper card leaves out the waiting message; the map's bar still shows it
    const waitingForLocation = viewer !== "helper" && Boolean(helper && trackingToken && !live);

    const about = readDescription(b.description, viewer);
    // Live: the job has started, or it's confirmed and we're inside its booked time
    const happeningNow =
        !closed &&
        b.jobStatus !== "completed" &&
        (b.jobStatus === "in_progress" ||
            b.jobStatus === "running_over" ||
            (b.approvalStatus === "confirmed" && now !== null && now >= Date.parse(b.dateTime) && now <= Date.parse(b.expectedEndAt ?? b.endsAt)));

    const liveStatus = !waitingForLocation && (
        <span className={liveFresh ? styles.liveOn : styles.muted}>
            {liveFresh && <span className={styles.liveDot} aria-hidden="true"/>}
            {liveLine}
        </span>
    );

    // Only the helper drives; everyone else just watches
    const stop = viewer === "helper" ? nextStop(b, Boolean(closed)) : null;
    const navigation = stop ? { url: navigationUrl(stop.address), label: stop.label } : null;

    return (
        <div className={viewer === "customer" ? styles.page : `${styles.page} ${styles.embedded}`}>
            <div className={styles.shell}>
                <section className={styles.mapWrap} aria-label="Live map">
                    <TrackingMap
                        pickup={b.pickup}
                        destination={b.destination}
                        helper={live}
                        helperStatus={b.stageLabel}
                        heading={liveTarget(b, Boolean(closed))}
                        navigate={viewer === "helper" ? navigation : null}
                        status={mapStatus(b, helper !== null, liveFresh, viewer)}
                        detail={liveLine}
                        live={happeningNow}
                    />
                </section>

                <Link href={back.href} className={styles.back}><ArrowLeft size={12}/> {back.label}</Link>
                <div className={styles.titleRow}>
                    <div>
                        <h1>{service}{b.vehicleSource ? ` · ${b.vehicleSource === "customer" ? (viewer === "customer" ? "Your car" : "Customer's car") : "Lemmido vehicle"}` : ""}</h1>
                        <p className={styles.muted}>{formatWhen(b.dateTime)} · Ref {b.bookingId.replace(/^bk_/, "").slice(0, 8).toUpperCase()}</p>
                    </div>
                    {showPrice && (
                        <div className={styles.price}>
                            {b.quoteAmount != null ? formatMoney(b.quoteAmount, b.currency ?? "INR") : "Quote to follow"}
                            <small>{paymentText(b.paymentStatus)}</small>
                            {priceAction && <div className={styles.pay}>{priceAction}</div>}
                        </div>
                    )}
                </div>

                {closed && (
                    <p className={styles.closed} role="status">
                        {closed}.{b.denialReason ? ` ${b.denialReason}` : ""}{b.cancellationReason ? ` ${b.cancellationReason}` : ""}
                    </p>
                )}

                <div className={styles.grid}>
                    <div className={styles.stack}>
                        {viewer !== "helper" && (
                            <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="helper-heading">
                                <h2 id="helper-heading">{viewer === "customer" ? `Your ${role}` : "Helper"}</h2>
                                {helper && (
                                    <PersonRow person={helper} title="Helper" subtitle={`Verified Lemmido ${role}`} extra={liveStatus}/>
                                )}
                                {!helper && !closed && viewer === "customer" && (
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
                                {!helper && viewer === "admin" && <p className={styles.muted}>No helper assigned yet.</p>}
                            </section>
                        )}

                        {viewer !== "customer" && customer && (
                            <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="customer-heading">
                                <h2 id="customer-heading">Customer</h2>
                                <PersonRow person={customer} title="Customer" extra={viewer === "helper" ? liveStatus : undefined}/>
                            </section>
                        )}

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
                            {statusActions}
                        </section>
                    </div>

                    <div className={styles.stack}>
                        <Schedule booking={b} viewer={viewer} closed={Boolean(closed)}/>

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
                                {b.serviceHrs && Number(b.serviceHrs) > 0 && (
                                    <div><dt>{b.serviceType === "driver" ? "Waiting time" : "Service hours"}</dt><dd>{Number(b.serviceHrs)} h</dd></div>
                                )}
                                {b.companionPurpose && <div><dt>Where to</dt><dd>{PURPOSES[b.companionPurpose] ?? b.companionPurpose}</dd></div>}
                                {about.extras && <div><dt>Extras</dt><dd>{about.extras}</dd></div>}
                                {showPrice && (
                                    <div><dt>Price</dt><dd>{b.quoteAmount != null ? formatMoney(b.quoteAmount, b.currency ?? "INR") : "Quote to follow"}</dd></div>
                                )}
                                {showPrice && b.payBy && b.paymentStatus !== "paid" && <div><dt>Pay by</dt><dd className={styles.warn}>{formatWhen(b.payBy)}</dd></div>}
                                {showPrice && b.overrunAmount != null && b.overrunStatus && b.overrunStatus !== "none" && (
                                    <div><dt>Extra time</dt><dd>{formatMoney(b.overrunAmount, b.currency ?? "INR")} ({b.overrunStatus})</dd></div>
                                )}
                            </dl>
                            {about.notes && (
                                <div className={styles.notes}>
                                    <h3>Notes</h3>
                                    <p>{about.notes}</p>
                                </div>
                            )}
                        </section>

                        {viewer === "customer" && (
                            <section className={`${styles.card} ${styles.help}`}>
                                <h2>Need help with this booking?</h2>
                                <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={styles.btnRed}>
                                    <WhatsApp size={16}/> WhatsApp Us
                                </a>
                            </section>
                        )}
                    </div>
                </div>

                {children}
            </div>
        </div>
    );
}
