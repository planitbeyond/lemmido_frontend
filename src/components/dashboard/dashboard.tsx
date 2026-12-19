"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { authClient } from "../../lib/auth-client";
import { formatMoney } from "../../lib/currency";
import {
    BellIcon,
    CalendarIcon,
    CalendarPlusIcon,
    ClockIcon,
    GridIcon,
    PersonIcon,
    PhoneIcon,
    ShieldIcon,
} from "./dashboard-icons";
import { WhatsApp } from "../landing/icons";
import { WHATSAPP_NUMBER } from "../landing/site-header";
import AnimatedHead from "./animated-head";
import SignedOut from "./signed-out";
import styles from "./dashboard.module.css";

// One booking from GET /bookings/mine. Amounts are minor units (paise for INR).
type Booking = {
    bookingId: string;
    serviceType: string;
    companionPurpose: string | null;
    vehicleSource: "ours" | "customer" | null;
    pickup: string | null;
    destination: string;
    dateTime: string;
    endsAt: string;
    serviceHrs: string | null;
    approvalMode: "auto" | "admin";
    approvalStatus: string;
    quoteAmount: number | null;
    currency: string;
    payBy: string | null;
    paymentStatus: string;
    jobStatus: string;
    // The helper's current step in words, e.g. "Driver has arrived" (null before the first)
    stageLabel: string | null;
    helperAssigned: boolean;
    description: string | null;
    helperName: string | null;
    denialReason: string | null;
    createdAt: string;
};

// `now` is when they loaded, so Upcoming and Past don't reshuffle while the page is open
type Loaded = { bookings: Booking[]; now: number } | { error: string };

type Tone = "red" | "amber" | "green" | "grey";

// "Book a Service" opens the landing page's services, where every service is shown
const SERVICES_HREF = "/#services";
// Next to it: a chat with Lemmido, opening with a message for someone who already books
const WHATSAPP_HREF = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Hi Lemmido, I have a question about my bookings.")}`;

// The bookings card shows one list at a time; the sidebar's two buttons switch it
type BookingView = "upcoming" | "history";

const NAV: { href: string; label: string; Icon: typeof GridIcon; view?: BookingView }[] = [
    { href: "#top", label: "Dashboard", Icon: GridIcon },
    { href: "#upcoming", label: "Upcoming bookings", Icon: CalendarIcon, view: "upcoming" },
    { href: "#history", label: "Booking history", Icon: ClockIcon, view: "history" },
    { href: "#profile", label: "Profile", Icon: PersonIcon },
];

// Bookings that won't go ahead, whatever their date
const CLOSED = ["denied", "declined", "expired", "cancelled"];

// What the customer should know about a booking, and how loudly
function statusOf(b: Booking): { label: string; tone: Tone } {
    switch (b.approvalStatus) {
        case "awaiting_payment":
            return { label: "Payment due", tone: "red" };
        case "pending_approval":
            return { label: "Preparing your quote", tone: "amber" };
        case "quoted":
            return { label: "Review your quote", tone: "red" };
        case "accepted":
            return { label: "Payment due", tone: "red" };
        case "confirmed":
            if (b.jobStatus === "completed") return { label: "Completed", tone: "grey" };
            if (b.jobStatus === "running_over") return { label: "Running over time", tone: "green" };
            if (b.jobStatus === "in_progress") return { label: b.stageLabel ?? "In progress", tone: "green" };
            return { label: "Confirmed", tone: "green" };
        case "denied":
            return { label: "Request declined", tone: "grey" };
        case "declined":
            return { label: "Quote declined", tone: "grey" };
        case "expired":
            return { label: "Expired", tone: "grey" };
        case "cancelled":
            return { label: "Cancelled", tone: "grey" };
        default:
            return { label: b.approvalStatus, tone: "grey" };
    }
}

function isHospital(b: Booking) {
    return b.serviceType === "companion" && b.companionPurpose === "hospital";
}

// A driver booking made from the airport transfer form, which notes it in the description
function isAirportTransfer(b: Booking) {
    return b.serviceType === "driver" && /^Airport transfer:/m.test(b.description ?? "");
}

function serviceTitle(b: Booking) {
    if (isHospital(b)) return "Hospital Visit";
    if (isAirportTransfer(b)) return "Airport Transfer";
    switch (b.serviceType) {
        case "driver":
            return "Driver Service";
        case "companion":
            return "Companion";
        case "tour_package":
            return "Guided Tour";
        case "staycation":
            return "Staycation";
        case "property":
            return "Property Care";
        default:
            return b.serviceType;
    }
}

function serviceImage(b: Booking) {
    if (isHospital(b)) return "/landing/service-hospital.jpg";
    if (isAirportTransfer(b)) return "/landing/service-airport.jpg";
    switch (b.serviceType) {
        case "driver":
            return "/landing/service-driver.jpg";
        case "companion":
            return "/landing/service-companion.jpg";
        case "tour_package":
            return "/landing/service-tour.jpg";
        case "staycation":
            return "/landing/cta-houseboat.jpg";
        case "property":
            return "/landing/service-property.jpg";
        default:
            return "/landing/service-companion.jpg";
    }
}

type Recipient = { name: string; relation: string | null; phone: string | null; self: boolean };

const RELATIONS: Record<string, string> = { "My Self": "You", "My Parents": "Parent", "Someone Else": "Family or friend" };

// Who the booking is for. The booking forms write it into the description
// ("Booking for: …", "Name: … (gender)", "Phone: …") until it has its own fields.
function recipientOf(b: Booking): Recipient | null {
    if (!b.description) return null;
    const field = (label: string) => b.description!.match(new RegExp(`^${label}:[ \\t]*(.*)$`, "m"))?.[1].trim() ?? "";
    const name = field("Name").replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (!name) return null;
    const whoFor = field("Booking for");
    const phone = field("Phone");
    return {
        name,
        relation: RELATIONS[whoFor] ?? (whoFor || null),
        // Only a country code means no number was given
        phone: /\d{5,}/.test(phone.replace(/\s/g, "")) ? phone : null,
        self: whoFor === "My Self",
    };
}

function isUpcoming(b: Booking, now: number) {
    return !CLOSED.includes(b.approvalStatus) && b.jobStatus !== "completed" && Date.parse(b.endsAt) >= now;
}

// India time, where every job happens: "06:00 AM Sun, 08 Sep 2027"
function formatWhen(iso: string) {
    const d = new Date(iso);
    const time = d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
    const day = d.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "2-digit", month: "short", year: "numeric" });
    return `${time} ${day.replace(/^(\w+) /, "$1, ")}`;
}

const KERALA_TZ = "Asia/Kolkata";

// The current time, updated every 30 seconds so the clocks stay right
function useNow() {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 30_000);
        return () => clearInterval(id);
    }, []);
    return now;
}

// The top of the dashboard: today's date, a greeting for the customer's time of day,
// and their time next to Kerala's (where the services happen). "Your time", not a city:
// the browser only knows the time zone, whose name is one city for a whole region.
// Someone already in India just sees Kerala.
function Greeting({ name, action }: { name: string | null | undefined; action: React.ReactNode }) {
    const now = useNow();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const inIndia = timeZone === KERALA_TZ || timeZone === "Asia/Calcutta";
    const date = new Date(now);
    const hour = date.getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const firstName = name?.trim().split(/\s+/)[0];
    const time = (zone?: string) => date.toLocaleTimeString("en-IN", { timeZone: zone, hour: "numeric", minute: "2-digit" }).toLowerCase();
    const keralaDay = date.toLocaleDateString("en-GB", { timeZone: KERALA_TZ, weekday: "short" });
    return (
        <section className={styles.greeting}>
            <div className={styles.greetingText}>
                <p className={styles.today}>
                    {date.toLocaleDateString("en-GB", { weekday: "long" })}, {date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}
                </p>
                <h1>{greeting}{firstName ? `, ${firstName}` : ""}</h1>
                <ul className={styles.clocks} aria-label="Current time">
                    {!inIndia && <li>Your time <strong>{time()}</strong></li>}
                    <li>Kerala <strong>{keralaDay} {time(KERALA_TZ)}</strong></li>
                </ul>
            </div>
            {action}
        </section>
    );
}

function detailsHref(b: Booking) {
    return `/dashboard/bookings/${encodeURIComponent(b.bookingId)}`;
}

// The signed-in customer's bookings from the backend, or why they couldn't load
function useMyBookings(signedIn: boolean) {
    const [loaded, setLoaded] = useState<Loaded | null>(null);

    useEffect(() => {
        if (!signedIn) return;
        const controller = new AbortController();
        (async () => {
            // A short-lived token that tells the backend who is asking
            const tokenRes = await fetch("/api/rt-token", { signal: controller.signal });
            if (!tokenRes.ok) throw new Error(`Couldn't check you're signed in (HTTP ${tokenRes.status}).`);
            const { token }: { token: string } = await tokenRes.json();
            const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/mine`, {
                headers: { authorization: `Bearer ${token}` },
                signal: controller.signal,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
            setLoaded({ bookings: data.bookings ?? [], now: Date.now() });
        })().catch((error: Error) => {
            if (error.name !== "AbortError") setLoaded({ error: error.message });
        });
        return () => controller.abort();
    }, [signedIn]);

    return loaded;
}

function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
    return <span className={`${styles.pill} ${styles[tone]}`}>{children}</span>;
}

function Thumb({ booking, className }: { booking: Booking; className: string }) {
    return (
        <span className={className}>
            <Image src={serviceImage(booking)} alt="" fill sizes="180px"/>
        </span>
    );
}

function BookingRow({ booking }: { booking: Booking }) {
    const status = statusOf(booking);
    const recipient = recipientOf(booking);
    return (
        <li className={styles.row}>
            <Thumb booking={booking} className={styles.rowImage}/>
            <div className={styles.rowMain}>
                {/* Where it's going is what tells bookings apart; the service goes underneath */}
                <h3 className={styles.rowTitle}>
                    <span className={styles.rowPlace} title={booking.destination || undefined}>{booking.destination || serviceTitle(booking)}</span>
                    <Pill tone={status.tone}>{status.label}</Pill>
                </h3>
                <span className={styles.rowFor}>
                    {booking.destination ? serviceTitle(booking) : null}
                    {booking.destination && recipient ? " · " : null}
                    {recipient ? `For : ${recipient.name}` : null}
                </span>
                <span className={styles.rowWhen}>
                    <CalendarIcon size={14}/> {formatWhen(booking.dateTime)}
                </span>
            </div>
            <div className={styles.rowSide}>
                <strong>{booking.quoteAmount !== null ? formatMoney(booking.quoteAmount, booking.currency) : "Quote to follow"}</strong>
                <Link href={detailsHref(booking)} className={styles.btnSmall}>View Details</Link>
            </div>
        </li>
    );
}

// Bookings shown per list before "View more"
const PAGE_SIZE = 3;

// "View more" under a list, then "Show less" once everything is showing
function MoreButton({ total, shown, setShown }: { total: number; shown: number; setShown: (n: number) => void }) {
    if (total <= PAGE_SIZE) return null;
    const remaining = total - shown;
    return (
        <button
            type="button"
            className={styles.moreBtn}
            onClick={() => setShown(remaining > 0 ? shown + PAGE_SIZE : PAGE_SIZE)}
        >
            {remaining > 0 ? `View more (${remaining})` : "Show less"}
        </button>
    );
}

// The customer's own page: greeting, profile, who they book for, their bookings and payments
export default function Dashboard() {
    const { data: session, isPending } = authClient.useSession();
    const loaded = useMyBookings(Boolean(session));
    // How many of each list are showing; "View more" adds another PAGE_SIZE
    const [upcomingShown, setUpcomingShown] = useState(PAGE_SIZE);
    const [historyShown, setHistoryShown] = useState(PAGE_SIZE);
    // A link or reload to #history opens that list. The lists only show once the session
    // has loaded in the browser, so reading the address here can't upset hydration.
    const [view, setView] = useState<BookingView>(() =>
        typeof window !== "undefined" && window.location.hash === "#history" ? "history" : "upcoming",
    );

    function showView(next: BookingView) {
        setView(next);
        window.history.replaceState(null, "", `#${next}`);
        // Once the list has switched, bring it into sight
        requestAnimationFrame(() => document.getElementById(next)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }

    if (isPending) return <div className={styles.loadingShell}><p className={styles.muted}>Loading your dashboard…</p></div>;

    if (!session) return <SignedOut/>;

    const user = session.user as { name?: string | null; email?: string | null; image?: string | null; phoneNumber?: string | null };
    const bookings = loaded && "bookings" in loaded ? loaded.bookings : [];
    const now = loaded && "now" in loaded ? loaded.now : 0;
    // Soonest first for upcoming; the API's latest-first order for history
    const upcoming = bookings.filter((b) => isUpcoming(b, now)).sort((a, b) => Date.parse(a.dateTime) - Date.parse(b.dateTime));
    const past = bookings.filter((b) => !isUpcoming(b, now));
    const upcomingList = upcoming.slice(0, upcomingShown);
    const history = past.slice(0, historyShown);

    // Bookings waiting on the customer: a quote to accept, or a booking to pay for
    const needsAction = bookings.filter((b) => b.approvalStatus === "quoted" || b.approvalStatus === "awaiting_payment");


    return (
        <div className={styles.app} id="top">
            <nav className={styles.sidebar} aria-label="Dashboard">
                <Link href="/" className={styles.logo} aria-label="Lemmido home">
                    <Image src="/landing/logo-mark.png" alt="" width={44} height={33}/>
                </Link>
                <ul className={styles.navList}>
                    {NAV.map(({ href, label, Icon, view: itemView }) => (
                        <li key={href}>
                            {itemView ? (
                                <button
                                    type="button"
                                    className={styles.navItem}
                                    aria-label={label}
                                    title={label}
                                    aria-pressed={view === itemView}
                                    onClick={() => showView(itemView)}
                                >
                                    <Icon size={18}/>
                                </button>
                            ) : (
                                <a href={href} className={styles.navItem} aria-label={label} title={label}>
                                    <Icon size={18}/>
                                </a>
                            )}
                        </li>
                    ))}
                    {/* A helper booking as a customer can go back to their helper portal */}
                    {session.user.role === "employee" && (
                        <li>
                            <Link href="/helper" className={styles.navItem} aria-label="Helper dashboard" title="Helper dashboard">
                                <ShieldIcon size={18}/>
                            </Link>
                        </li>
                    )}
                </ul>
            </nav>

            <div className={styles.main}>
                <header className={styles.topbar}>
                    {needsAction.length > 0 ? (
                        <Link
                            href={detailsHref(needsAction[0])}
                            className={styles.bell}
                            aria-label={`${needsAction.length} booking${needsAction.length === 1 ? " needs" : "s need"} your attention`}
                        >
                            <BellIcon size={18}/>
                            <span className={styles.bellDot}/>
                        </Link>
                    ) : (
                        <span className={styles.bell} title="No new notifications" aria-label="No new notifications" role="img">
                            <BellIcon size={18}/>
                        </span>
                    )}
                </header>

                <Greeting
                    name={user.name}
                    action={
                        <div className={styles.greetingActions}>
                            <a
                                href={WHATSAPP_HREF}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.whatsappBtn}
                                aria-label="WhatsApp Lemmido"
                                title="WhatsApp Lemmido"
                            >
                                <WhatsApp size={18}/>
                            </a>
                            <Link href={SERVICES_HREF} className={styles.btnRed}>
                                Book a Service <CalendarPlusIcon size={16}/>
                            </Link>
                        </div>
                    }
                />

                <section className={styles.card} id="profile" aria-labelledby="profile-heading">
                    <h2 id="profile-heading" className={styles.cardTitle}>Profile</h2>
                    <div className={styles.profileTop}>
                        {user.image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- the sign-in provider's picture, any host
                            <img src={user.image} alt="" className={styles.avatar}/>
                        ) : (
                            <AnimatedHead className={styles.avatar}/>
                        )}
                        <div className={styles.profileName}>
                            <strong>{user.name || "My account"}</strong>
                            <span>{user.email}</span>
                        </div>
                    </div>
                    <ul className={styles.contactList}>
                        <li><PhoneIcon size={18}/><span>{user.phoneNumber || <span className={styles.mutedInline}>No phone number yet</span>}</span></li>
                    </ul>
                </section>

                {view === "upcoming" && (
                <section className={styles.card} id="upcoming" aria-labelledby="upcoming-heading">
                    <div className={styles.cardHead}>
                        <h2 id="upcoming-heading" className={styles.cardTitle}>Upcoming Bookings</h2>
                        {upcoming.length > 0 && <span className={styles.count}>{upcoming.length} upcoming</span>}
                    </div>
                    {!loaded && <p className={styles.muted}>Loading your bookings…</p>}
                    {loaded && "error" in loaded && <p className={styles.error} role="alert">Couldn&apos;t load your bookings: {loaded.error}</p>}
                    {loaded && "bookings" in loaded && upcomingList.length === 0 && (
                        <div className={styles.empty}>
                            <p>No upcoming bookings.</p>
                            <Link href={SERVICES_HREF} className={styles.btnRed}>Book a Service</Link>
                        </div>
                    )}
                    {upcomingList.length > 0 && (
                        <ul className={styles.rows}>
                            {upcomingList.map((b) => <BookingRow key={b.bookingId} booking={b}/>)}
                        </ul>
                    )}
                    <MoreButton total={upcoming.length} shown={upcomingShown} setShown={setUpcomingShown}/>
                </section>
                )}

                {view === "history" && (
                <section className={styles.card} id="history" aria-labelledby="history-heading">
                    <div className={styles.cardHead}>
                        <h2 id="history-heading" className={styles.cardTitle}>Recent Booking History</h2>
                        {past.length > 0 && <span className={styles.count}>{past.length} past</span>}
                    </div>
                    {!loaded && <p className={styles.muted}>Loading your bookings…</p>}
                    {loaded && "error" in loaded && <p className={styles.error} role="alert">Couldn&apos;t load your bookings: {loaded.error}</p>}
                    {loaded && "bookings" in loaded && past.length === 0 && (
                        <p className={styles.muted}>No past bookings yet.</p>
                    )}
                    {history.length > 0 && (
                        <ul className={styles.rows}>
                            {history.map((b) => <BookingRow key={b.bookingId} booking={b}/>)}
                        </ul>
                    )}
                    <MoreButton total={past.length} shown={historyShown} setShown={setHistoryShown}/>
                </section>
                )}
            </div>
        </div>
    );
}
