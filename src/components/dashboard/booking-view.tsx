"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { formatMoney } from "../../lib/currency";
import { LOCATION_STALE_MS, useHelperLocation, type Live } from "../../lib/use-helper-location";
import { ArrowLeft, Phone, WhatsApp } from "../landing/icons";
import { WHATSAPP_URL } from "../landing/site-header";
import TrackingMap, { type Heading } from "./tracking-map";
import CustomerCard from "./customer-card";
import { BookingStatusBlock, LiveProgressBlock } from "./status-blocks";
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
    // A driver bringing the customer back; and which way an airport transfer goes
    roundTrip?: boolean;
    airportDirection?: string | null;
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
    // For the booking status block: how it's approved, when it was booked or cancelled,
    // and any money going back to the customer
    approvalMode?: string | null;
    createdAt?: string | null;
    cancelledAt?: string | null;
    refund?: "refunded" | "returned" | "due" | null;
    // Where the job ends (staff only), for the helper's last navigation leg
    base?: { lat: number; lng: number } | null;
};

export type Person = {
    name: string | null;
    phoneNumber: string | null;
    email?: string | null;
    // The customer's ISO country code and photo, for their card (staff only)
    country?: string | null;
    image?: string | null;
};

export type { Live } from "../../lib/use-helper-location";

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
        case "denied": return viewer === "customer" ? "We regret that we were unable to accept this booking" : "This booking wasn't accepted";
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

// Where the helper is heading at their current step, for the map's live route:
// to the pickup when setting out (or the property, which has no pickup), on to the
// destination once they've set off with the customer, and back to the pickup on
// the way home. Nowhere while they're at a stop, or once the job is over.
export function liveTarget(b: Pick<ViewBooking, "pickup" | "jobStage" | "jobStatus">, closed: boolean): Heading {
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

// The helper's drive, leg by leg, for their "Start navigation" button and the route
// strip under it: to the pickup (or the property), on to the destination, back home
// with the customer (driver and companion jobs), and finally back to base. Each leg is
// done once the step that ends it is marked: arriving at a stop, or finishing the job.
export type RouteLeg = { label: string; url: string; done: boolean };

function routeLegs(b: ViewBooking, closed: boolean): RouteLeg[] {
    if (closed || b.jobStatus === "completed") return [];
    const reached = b.stages.findIndex((s) => s.key === b.jobStage);
    const has = (key: string) => b.stages.some((s) => s.key === key);
    // Done once `stage` (or a later step) is marked; a missing step never ends a leg
    const doneAt = (stage: string) => {
        const i = b.stages.findIndex((s) => s.key === stage);
        return i >= 0 && reached >= i;
    };
    const legs: RouteLeg[] = [];
    if (b.pickup) {
        legs.push({ label: "pickup", url: navigationUrl(b.pickup), done: doneAt("arrived") });
        // Driver and companion wait at the destination; airport transfers drop off there
        legs.push({ label: "destination", url: navigationUrl(b.destination), done: doneAt(has("at_destination") ? "at_destination" : "dropped_off") });
        if (has("heading_back")) legs.push({ label: "home", url: navigationUrl(b.pickup), done: doneAt("dropped_off") });
    } else {
        // A property job: the property is the only stop
        legs.push({ label: "property", url: navigationUrl(b.destination), done: doneAt("arrived") });
    }
    if (b.base) legs.push({ label: "base", url: navigationUrl(`${b.base.lat},${b.base.lng}`), done: false });
    return legs;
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
    helper: { "My Self": "Self", "My Parents": "Parent", "Someone Else": "Others" },
    admin: { "My Self": "Self", "My Parents": "Parent", "Someone Else": "Others" },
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
        name,
        gender,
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
        case "awaiting_payment": return "Payment due";
        case "pending_approval": return "Preparing your quote";
        case "quoted": return "Review your quote";
        case "accepted": return "Payment due";
        case "denied": return "Request declined";
        case "declined": return "Quote declined";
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
// What kind of service, for the "Service for" block: "Driver · Round trip",
// "Hospital visit", "Airport transfer · To the airport"…
function serviceTypeLabel(b: ViewBooking): string {
    switch (b.serviceType) {
        case "driver":
            return `Driver · ${b.roundTrip || b.vehicleSource === "customer" ? "Round trip" : "One way"}`;
        case "companion": {
            const purpose = b.companionPurpose && b.companionPurpose !== "other" ? PURPOSES[b.companionPurpose] : null;
            return purpose ? `${purpose} visit` : "Companion visit";
        }
        case "airport_transfer":
            return b.airportDirection === "from_airport"
                ? "Airport transfer · From the airport"
                : b.airportDirection === "to_airport" ? "Airport transfer · To the airport" : "Airport transfer";
        default:
            return SERVICE_NAMES[b.serviceType] ?? b.serviceType;
    }
}

// The city from an address: Google's addresses end "…, City, State [PIN], Country", so
// it's the part before the state ("Elamakkara, Kochi, Keralam, India" → "Kochi").
// A short address gives its first part.
function cityOf(address: string | null): string | null {
    const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return null;
    return parts.length >= 3 ? parts[parts.length - 3]! : parts[0]!;
}

// A small ♀ / ♂ next to the gender; nothing for anything else
function GenderIcon({ gender }: { gender: string }) {
    const g = gender.toLowerCase();
    if (g !== "male" && g !== "female") return null;
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            {g === "female"
                ? <><circle cx="12" cy="9" r="6"/><path d="M12 15v7M9 19h6"/></>
                : <><circle cx="10" cy="14" r="6"/><path d="M14.5 9.5 20 4M15 4h5v5"/></>}
        </svg>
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
    const liveFresh = live !== null && now !== null && now - live.timestamp < LOCATION_STALE_MS;
    const closed = closedText(b.approvalStatus, viewer);
    const showPrice = viewer !== "helper";
    // The helper's card is for viewers other than the helper; the customer stops seeing
    // it once the booking won't go ahead
    const showHelper = viewer === "admin" || (viewer === "customer" && !closed);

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

    const about = readDescription(b.description, viewer);
    const pickupCity = cityOf(b.pickup ?? b.destination);
    // Live: the job has started, or it's confirmed and we're inside its booked time
    const happeningNow =
        !closed &&
        b.jobStatus !== "completed" &&
        (b.jobStatus === "in_progress" ||
            b.jobStatus === "running_over" ||
            (b.approvalStatus === "confirmed" && now !== null && now >= Date.parse(b.dateTime) && now <= Date.parse(b.expectedEndAt ?? b.endsAt)));

    // Only the helper drives; everyone else just watches. The button points at the first
    // leg not yet done, and moves on to the next as soon as one is opened in Google Maps
    // (the helper marks the step on arrival, which keeps it there).
    const legs = viewer === "helper" ? routeLegs(b, Boolean(closed)) : [];
    const firstOpen = legs.findIndex((l) => !l.done);
    const [opened, setOpened] = useState<{ stage: string | null; leg: number } | null>(null);
    const openedLeg = opened && opened.stage === b.jobStage ? opened.leg : -1;
    const activeLeg = firstOpen < 0 ? -1 : Math.min(Math.max(firstOpen, openedLeg + 1), legs.length - 1);
    const navigation = activeLeg >= 0
        ? {
            url: legs[activeLeg]!.url,
            label: legs[activeLeg]!.label,
            legs: legs.map((l, i) => ({ ...l, state: l.done ? ("done" as const) : i === activeLeg ? ("current" as const) : ("todo" as const) })),
            onOpen: (label: string) => {
                const i = legs.findIndex((l) => l.label === label);
                if (i >= 0) setOpened({ stage: b.jobStage, leg: i });
            },
        }
        : null;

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
                        {/* The customer sees the reasons in the status timeline, not here */}
                        {closed}.{viewer !== "customer" && b.denialReason ? ` ${b.denialReason}` : ""}{viewer !== "customer" && b.cancellationReason ? ` ${b.cancellationReason}` : ""}
                    </p>
                )}

                <div className={styles.grid}>
                    <div className={styles.stack}>
                        {showHelper && helper && (
                            // The helper, in the same card the helper sees the customer in. Live
                            // location is only on the map above.
                            <CustomerCard
                                customer={helper}
                                title={viewer === "customer" ? `Your ${role}` : "Helper"}
                                badge={`Verified Lemmido ${role}`}
                                headingId="helper-heading"
                                smallName
                            />
                        )}
                        {showHelper && !helper && viewer === "customer" && (
                            // The same card, blurred, until a helper is assigned
                            <CustomerCard
                                customer={{ name: "Lemmido Helper", phoneNumber: "+91 98765 43210" }}
                                title={`Your ${role}`}
                                badge={`Verified Lemmido ${role}`}
                                headingId="helper-heading"
                                smallName
                                placeholder={`Your ${role}'s name and number appear here once they're assigned.`}
                            />
                        )}
                        {showHelper && !helper && viewer === "admin" && (
                            <section className={`${styles.card} ${styles.tinted}`} aria-labelledby="helper-heading">
                                <h2 id="helper-heading">Helper</h2>
                                <p className={styles.muted}>No helper assigned yet.</p>
                            </section>
                        )}

                        {viewer !== "customer" && customer && (
                            <CustomerCard customer={customer}/>
                        )}

                        {/* How the booking got confirmed, then the helper's steps on the day */}
                        <BookingStatusBlock
                            booking={b}
                            hasHelper={helper !== null}
                            viewer={viewer}
                            cardClassName={styles.card}
                        />
                        {(!closed || b.stages.some((st) => st.at)) && (
                            <LiveProgressBlock booking={b} cardClassName={styles.card}>
                                {statusActions}
                            </LiveProgressBlock>
                        )}
                    </div>

                    <div className={styles.stack}>
                        <Schedule booking={b} viewer={viewer} closed={Boolean(closed)}/>

                        {(about.name || about.whoFor) && (
                            // White, with a pink edge and glow: who the service is for, their
                            // gender and who they are to the customer, and how to reach them
                            <section className={`${styles.card} ${styles.serviceFor}`} aria-labelledby="service-for-heading">
                                <div className={styles.serviceForHead}>
                                    <div>
                                        <p className={styles.serviceForLabel}>Service for</p>
                                        <h2 id="service-for-heading" className={styles.personName}>{about.name ?? "Not given"}</h2>
                                        {(about.gender || about.whoFor || pickupCity) && (
                                            <p className={styles.personMeta}>
                                                {about.gender && (
                                                    <span>
                                                        <GenderIcon gender={about.gender}/>
                                                        {about.gender}
                                                    </span>
                                                )}
                                                {about.gender && about.whoFor && <span aria-hidden="true">·</span>}
                                                {about.whoFor && <span>{about.whoFor}</span>}
                                                {(about.gender || about.whoFor) && pickupCity && <span aria-hidden="true">·</span>}
                                                {/* Where they're picked up (the property, for a property job) */}
                                                {pickupCity && <strong className={styles.personCity}>{pickupCity}</strong>}
                                            </p>
                                        )}
                                    </div>
                                    {about.phone && (
                                        <div className={styles.contactButtons}>
                                            <a
                                                href={`https://wa.me/${about.phone.replace(/\D/g, "")}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={styles.whatsappButton}
                                                aria-label={`WhatsApp ${about.name ?? "them"} on ${about.phone}`}
                                            >
                                                <WhatsApp size={18}/>
                                            </a>
                                            <a
                                                href={`tel:${about.phone.replace(/[^\d+]/g, "")}`}
                                                className={styles.callButton}
                                                aria-label={`Call ${about.name ?? "them"} on ${about.phone}`}
                                            >
                                                <Phone size={16}/>
                                            </a>
                                        </div>
                                    )}
                                </div>
                                {about.phone && <p className={styles.personPhone}>{about.phone}</p>}
                                <p className={styles.serviceType}>{serviceTypeLabel(b)}</p>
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
