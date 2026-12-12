"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import type { AdminAlert, BookingDetail, BookingRow, DashboardData, ExtraBill } from "../../lib/admin-api";
import { ADMIN_TABS, bookingHref, getBookingOrigin, type AdminTabId } from "../../lib/admin-navigation";
import { CalendarIcon, SearchIcon } from "../dashboard/dashboard-icons";
import base from "../dashboard/dashboard.module.css";
import styles from "./admin.module.css";
import {
    AdminShell,
    ConfirmButton,
    formatMoney,
    formatWhen,
    HelperSelect,
    NoticeBar,
    Pill,
    ReasonForm,
    serviceImage,
    serviceTitle,
    statusOf,
    useAdminAction,
    useAdminData,
} from "./admin-shared";

// How often open alerts are checked (datamodel.md: every 30 seconds)
const ALERT_POLL_MS = 30 * 1000;
// Bookings change without the admin (customers, the deadline job)
const DASHBOARD_POLL_MS = 60 * 1000;
// Bookings shown per list before "View more"
const PAGE_SIZE = 5;
const HISTORY_STATUSES = ["completed", "cancelled", "denied", "declined", "expired"] as const;
type HistoryStatus = "all" | (typeof HISTORY_STATUSES)[number];

const ALERT_KINDS: Record<AdminAlert["kind"], string> = {
    next_at_risk: "Next appointment at risk",
    job_not_started: "Scheduled job never started",
    running_over: "Running over",
    break_due: "Break due",
};

function matches(query: string, ...values: (string | null)[]) {
    return !query || values.filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase());
}

function matchesRow(query: string, b: BookingRow) {
    return matches(query, b.bookingId, serviceTitle(b.serviceType), b.destination, b.customerName, b.customerPhone, b.helperName,
        b.needsReview ? "Needs review Job never started" : statusOf(b.approvalStatus, b.jobStatus).label);
}

function bookingMetric(raw: string | null | undefined) {
    if (!raw?.trim()) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
}

type BookingMetricsData = Partial<Pick<BookingRow, "effortHrs" | "distanceKm">>;
type SortableBooking = Pick<BookingRow, "dateTime"> & BookingMetricsData;

const SORT_OPTIONS = {
    appointment: { label: "Time", ascending: "earliest", descending: "latest", value: (row: SortableBooking) => Date.parse(row.dateTime) },
    duration: { label: "Duration", ascending: "shortest", descending: "longest", value: (row: SortableBooking) => bookingMetric(row.effortHrs) },
    distance: { label: "Distance", ascending: "shortest", descending: "longest", value: (row: SortableBooking) => bookingMetric(row.distanceKm) },
};

type SortKey = keyof typeof SORT_OPTIONS;
type SortDirection = "ascending" | "descending";
type SortOrder = "original" | `${SortKey}-${SortDirection}`;
type SortSelection = { order: SortOrder; onChange: (order: SortOrder) => void };

function sortRows<T extends SortableBooking>(rows: T[], order: SortOrder = "original"): T[] {
    if (order === "original") return rows;
    const [key, direction] = order.split("-") as [SortKey, SortDirection];
    const { value } = SORT_OPTIONS[key];
    const sign = direction === "ascending" ? 1 : -1;
    return [...rows].sort((a, b) => {
        const av = value(a);
        const bv = value(b);
        const aMissing = av === null || !Number.isFinite(av);
        const bMissing = bv === null || !Number.isFinite(bv);
        if (aMissing || bMissing) return Number(aMissing) - Number(bMissing);
        return (av - bv) * sign;
    });
}

function SortControl({ order, onChange }: SortSelection) {
    return (
        <label className={styles.sortField}>
            <span className={styles.sortLabel}>Sort by</span>
            <select value={order} onChange={(event) => onChange(event.target.value as SortOrder)}>
                <option value="original">Original order</option>
                {Object.entries(SORT_OPTIONS).flatMap(([key, { label, ascending, descending }]) => [
                    <option key={`${key}-ascending`} value={`${key}-ascending`}>{label} · {ascending}</option>,
                    <option key={`${key}-descending`} value={`${key}-descending`}>{label} · {descending}</option>,
                ])}
            </select>
        </label>
    );
}

function BookingMetrics({ effortHrs, distanceKm }: BookingMetricsData) {
    const duration = bookingMetric(effortHrs);
    const distance = bookingMetric(distanceKm);
    return (
        <div className={styles.bookingMetrics}>
            <span>Helper duration <strong>{duration === null ? "unavailable" : `${duration} h`}</strong></span>
            <span>Trip distance <strong>{distance === null ? "unavailable" : `${distance} km`}</strong></span>
        </div>
    );
}

function Row({ booking, from }: { booking: BookingRow; from: AdminTabId }) {
    const status = statusOf(booking.approvalStatus, booking.jobStatus);
    const action = booking.approvalStatus === "pending_approval" ? "Review" : "View";
    const hasAppointmentTime = Number.isFinite(Date.parse(booking.dateTime));

    return (
        <li className={`${base.row} ${styles.bookingRow}`}>
            <span className={`${base.rowImage} ${styles.bookingImage}`}>
                <Image src={serviceImage(booking.serviceType)} alt="" fill sizes="104px"/>
            </span>
            <div className={base.rowMain}>
                <h3 className={base.rowTitle}>
                    {serviceTitle(booking.serviceType)} {booking.needsReview
                        ? <Pill tone="amber">Needs review</Pill>
                        : <Pill tone={status.tone}>{status.label}</Pill>}
                </h3>
                <span className={base.rowFor}>
                    {booking.customerName || "Unnamed customer"}
                    {booking.customerPhone ? ` · ${booking.customerPhone}` : ""}
                </span>
                <span className={base.rowFor}>
                    {booking.destination} · {booking.helperName ? `Helper: ${booking.helperName}` : "No helper assigned"}
                </span>
                {booking.needsReview && <span className={base.rowFor}>Scheduled time passed · Job never started</span>}
                <span className={`${base.rowWhen} ${styles.bookingTime}`}>
                    <CalendarIcon size={14}/>
                    {hasAppointmentTime ? <time dateTime={booking.dateTime}>{formatWhen(booking.dateTime)}</time> : <span>Appointment time unavailable</span>}
                </span>
                {booking.completedAt && <span className={base.rowFor}>Completed <time dateTime={booking.completedAt}>{formatWhen(booking.completedAt)}</time></span>}
                <BookingMetrics effortHrs={booking.effortHrs} distanceKm={booking.distanceKm}/>
            </div>
            <div className={`${base.rowSide} ${styles.bookingSide}`}>
                <strong>{formatMoney(booking.quoteAmount, booking.currency)}</strong>
                <Link href={bookingHref(booking.bookingId, from)} className={base.btnSmall} aria-label={`${action} booking ${booking.bookingId}`}>{action}</Link>
            </div>
        </li>
    );
}

function BookingSection({
    rows,
    from,
    query,
    empty,
    error,
    sort,
}: {
    rows: BookingRow[] | undefined;
    from: AdminTabId;
    query: string;
    empty: string;
    error?: string;
    sort?: SortSelection;
}) {
    const [shown, setShown] = useState(PAGE_SIZE);
    const found = (rows ?? []).filter((b) => matchesRow(query, b));
    const ordered = sortRows(found, sort?.order);
    if (!rows && error) return null;

    return (
        <div className={base.card}>
            {rows && (
                <div className={styles.listToolbar}>
                    <p className={base.muted} role="status">
                        {found.length ? `${found.length} ${query ? "matching " : ""}${found.length === 1 ? "booking" : "bookings"}` : query ? "No bookings match your search." : empty}
                    </p>
                    {sort && <SortControl {...sort}/>}
                </div>
            )}
            {!rows && !error && <p className={base.muted} role="status">Loading bookings…</p>}
            {found.length > 0 && (
                <ul className={base.rows}>
                    {ordered.slice(0, shown).map((b) => <Row key={b.bookingId} booking={b} from={from}/>)}
                </ul>
            )}
            {found.length > PAGE_SIZE && (
                <button type="button" className={base.moreBtn} onClick={() => setShown(shown < found.length ? shown + PAGE_SIZE : PAGE_SIZE)}>
                    {shown < found.length ? `View more (${found.length - shown})` : "Show less"}
                </button>
            )}
        </div>
    );
}

// Picks another helper for an alert's next appointment
function NextHelperForm({
    path,
    bookingId,
    busy,
    run,
}: {
    path: string;
    bookingId: string;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    const [helperId, setHelperId] = useState("");
    const [refresh, setRefresh] = useState(0);
    // The alert doesn't say who is on the next appointment, so it's looked up
    const next = useAdminData<BookingDetail>(`/bookings/${encodeURIComponent(bookingId)}`);

    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!helperId) return;
                const failure = await run(`${path}/change-helper`, "Helper changed for the next appointment.", { helper_id: helperId });
                if (failure) setRefresh((n) => n + 1);
            }}
        >
            <HelperSelect bookingId={bookingId} value={helperId} onChange={setHelperId} excludeId={next.data?.helper?.id} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !helperId}>Assign helper</button>
        </form>
    );
}

function AlertItem({
    alert,
    busy,
    run,
}: {
    alert: AdminAlert;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    // Which of the next appointment's two forms is open
    const [open, setOpen] = useState<"helper" | "cancel" | null>(null);
    const path = `/alerts/${encodeURIComponent(alert.alertId)}`;
    const next = alert.nextBooking;
    const missedStart = alert.kind === "job_not_started";

    return (
        <li className={`${styles.alert} ${next || missedStart ? styles.urgent : ""}`}>
            <h3 className={base.rowTitle}>
                {ALERT_KINDS[alert.kind] ?? alert.kind}
                {next && <Pill tone="red">Urgent</Pill>}
            </h3>
            <p>{alert.message}</p>
            <p className={base.muted}>
                {missedStart ? alert.booking.bookingId : (
                    <Link href={bookingHref(alert.booking.bookingId, "alerts")} className={styles.link}>
                        {alert.booking.bookingId}
                    </Link>
                )}
                {" · "}{alert.booking.customerName || "Unnamed customer"} · {alert.booking.destination} · Raised {formatWhen(alert.createdAt)}
            </p>
            {next && (
                <p className={base.muted}>
                    Next appointment:{" "}
                    <Link href={bookingHref(next.bookingId, "alerts")} className={styles.link}>{next.bookingId}</Link>
                    {" · "}{next.destination} · {formatWhen(next.dateTime)}
                </p>
            )}
            <div className={styles.actions}>
                {missedStart && <Link href={bookingHref(alert.booking.bookingId, "alerts")} className={base.btnSmall}>Review booking</Link>}
                {next && (
                    <>
                        <button type="button" className={base.btnSmall} aria-expanded={open === "helper"} onClick={() => setOpen(open === "helper" ? null : "helper")}>
                            Change helper
                        </button>
                        <button type="button" className={base.btnSmall} aria-expanded={open === "cancel"} onClick={() => setOpen(open === "cancel" ? null : "cancel")}>
                            Cancel appointment
                        </button>
                    </>
                )}
                <ConfirmButton
                    label="Dismiss"
                    question="Dismiss this alert?"
                    busy={busy}
                    onConfirm={() => void run(`${path}/dismiss`, "Alert dismissed.")}
                />
            </div>
            {next && open === "helper" && <NextHelperForm path={path} bookingId={next.bookingId} busy={busy} run={run}/>}
            {next && open === "cancel" && (
                <ReasonForm
                    label="Cancellation reason"
                    submit="Cancel the next appointment"
                    busy={busy}
                    onSubmit={(reason) =>
                        void run(`${path}/cancel-appointment`, "Next appointment cancelled.", { cancellation_reason: reason })
                    }
                />
            )}
        </li>
    );
}

function ExtraBills({
    bills,
    from,
    bookingSummaries,
    query,
    error,
    showHeading,
    sort,
    busy,
    run,
}: {
    bills: ExtraBill[] | undefined;
    from: "overview" | "extra-bills";
    bookingSummaries?: BookingRow[];
    query: string;
    error?: string;
    showHeading: boolean;
    sort?: SortSelection;
    busy: boolean;
    run: ReturnType<typeof useAdminAction>["run"];
}) {
    const found = (bills ?? []).filter((b) => matches(query, b.bookingId, serviceTitle(b.serviceType), b.destination, b.customerName, b.helperName));
    if (!bills && error) return null;

    const summaries = new Map(bookingSummaries?.map((row) => [row.bookingId, row]));
    const ordered = sortRows(found.map((bill) => {
        const booking = summaries.get(bill.bookingId);
        return { ...bill, effortHrs: booking?.effortHrs, distanceKm: booking?.distanceKm };
    }), sort?.order);

    return (
        <div className={base.card}>
            {showHeading && <h3 className={base.cardTitle}>Extra bills</h3>}
            {!bills && !error && <p className={base.muted} role="status">Loading extra bills…</p>}
            {bills && (
                <div className={styles.listToolbar}>
                    <p className={base.muted} role="status">
                        {found.length ? `${found.length} ${query ? "matching " : ""}${found.length === 1 ? "extra bill" : "extra bills"}` : query ? "No extra bills match your search." : "No unpaid extra bills."}
                    </p>
                    {sort && <SortControl {...sort}/>}
                </div>
            )}
            {found.length > 0 && (
                <ul className={base.rows}>
                    {ordered.map((b) => (
                        <li key={b.bookingId} className={styles.bill}>
                            <div className={base.rowMain}>
                                <h3 className={base.rowTitle}>{serviceTitle(b.serviceType)} <Pill tone="red">Unpaid</Pill></h3>
                                <span className={base.rowFor}>
                                    {b.customerName || "Unnamed customer"} · {b.destination}
                                    {b.helperName ? ` · Helper: ${b.helperName}` : ""}
                                </span>
                                <span className={base.rowWhen}>
                                    <CalendarIcon size={14}/> {formatWhen(b.dateTime)}
                                    {b.overrunHrs ? ` · ${Number(b.overrunHrs)} h extra` : ""}
                                </span>
                                {sort && <BookingMetrics effortHrs={b.effortHrs} distanceKm={b.distanceKm}/>}
                            </div>
                            <div className={styles.actions}>
                                <strong>{formatMoney(b.overrunAmount, b.currency)}</strong>
                                <Link href={bookingHref(b.bookingId, from)} className={base.btnSmall} aria-label={`View booking ${b.bookingId}`}>View</Link>
                                <ConfirmButton
                                    label="Waive"
                                    question="Waive this bill?"
                                    busy={busy}
                                    onConfirm={() => void run(`/bookings/${encodeURIComponent(b.bookingId)}/waive-extra-bill`, "Extra bill waived.")}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

type SortableTabId = Exclude<AdminTabId, "overview">;

const BOOKING_QUEUES = {
    "to-approve": { field: "to_be_approved", empty: "No requests are waiting for approval." },
    awaiting: { field: "awaiting_customer", empty: "No bookings are waiting on a customer." },
    approved: { field: "approved", empty: "No confirmed bookings in progress or scheduled." },
    history: { field: "history", empty: "No bookings with this status." },
} as const;

function subscribeToHash(onChange: () => void) {
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
}

const getHash = () => window.location.hash.slice(1);
const getServerHash = () => "";

export default function AdminDashboard({ adminName }: { adminName: string }) {
    const dashboard = useAdminData<DashboardData>("/dashboard", DASHBOARD_POLL_MS);
    const alerts = useAdminData<{ alerts: AdminAlert[] }>("/alerts", ALERT_POLL_MS);
    const bills = useAdminData<{ extraBills: ExtraBill[] }>("/extra-bills", DASHBOARD_POLL_MS);
    const [query, setQuery] = useState("");
    const [historyStatus, setHistoryStatus] = useState<HistoryStatus>("all");
    const [sortOrders, setSortOrders] = useState<Partial<Record<SortableTabId, SortOrder>>>({});
    const hash = useSyncExternalStore(subscribeToHash, getHash, getServerHash);
    const origin = getBookingOrigin(hash);
    const active = ADMIN_TABS.find((tab) => tab.id === origin) ?? ADMIN_TABS[0];
    const tab = active.id;
    const sort: SortSelection | undefined = tab === "overview" ? undefined : {
        order: sortOrders[tab] ?? (tab === "to-approve" ? "appointment-ascending" : tab === "history" ? "appointment-descending" : "original"),
        onChange: (order) => setSortOrders((current) => ({ ...current, [tab]: order })),
    };
    const sectionHeader = useRef<HTMLElement>(null);
    const alertsHeading = useRef<HTMLHeadingElement>(null);
    const searchInput = useRef<HTMLInputElement>(null);
    const search = query.trim();

    useEffect(() => {
        if (hash === "alerts") alertsHeading.current?.focus();
        else if (getBookingOrigin(hash) === tab) sectionHeader.current?.focus();
    }, [hash, tab]);

    // An action can change any of the three
    const reloadAll = () => {
        dashboard.reload();
        alerts.reload();
        bills.reload();
    };
    const { busy, notice, run } = useAdminAction(reloadAll);

    const data = dashboard.data;
    const openAlerts = alerts.data?.alerts;
    const alertCount = openAlerts?.length ?? data?.open_alert_count;
    const extraBills = bills.data?.extraBills;
    const queue = tab !== "overview" && tab !== "extra-bills" ? BOOKING_QUEUES[tab] : undefined;
    const queues = data && {
        ...data,
        approved: data.approved.filter((booking) => booking.jobStatus !== "completed"),
        history: [
            ...data.approved.filter((booking) => booking.jobStatus === "completed"),
            ...data.cancelled,
            ...(data.closed_history ?? []),
        ],
    };
    const queueRows = queue && queues?.[queue.field];
    const filteredRows = tab === "history" && historyStatus !== "all"
        ? queueRows?.filter((booking) => historyStatus === "completed"
            ? booking.jobStatus === "completed" && booking.approvalStatus === "confirmed"
            : booking.approvalStatus === historyStatus)
        : queueRows;
    const showAllResults = tab === "overview" && Boolean(search);
    const refreshing = dashboard.refreshing || alerts.refreshing || bills.refreshing;
    const allBookings = showAllResults && queues ? Object.values(BOOKING_QUEUES).flatMap(({ field }) => queues[field]) : undefined;
    const loadErrors = [
        { source: "Bookings", message: (queue || showAllResults || (tab === "extra-bills" && !data)) && dashboard.error },
        { source: "Alerts", message: tab === "overview" && alerts.error },
        { source: "Extra bills", message: (tab === "extra-bills" || showAllResults) && bills.error },
    ];

    const counts: Record<AdminTabId, number | undefined> = {
        "to-approve": data?.to_be_approved.length,
        awaiting: data?.awaiting_customer.length,
        approved: queues?.approved.length,
        "extra-bills": extraBills?.length ?? data?.extra_bills.length,
        history: queues?.history.length,
        overview: undefined,
    };

    return (
        <AdminShell
            adminName={adminName}
            alertCount={alertCount}
            tabs={
                <nav className={styles.tabs} aria-label="Admin sections">
                    {ADMIN_TABS.map((t) => (
                        <a
                            key={t.id}
                            href={`#${t.id}`}
                            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ""}`}
                            aria-current={tab === t.id ? "location" : undefined}
                        >
                            {t.label}
                            {counts[t.id] !== undefined && <span className={styles.tabCount}>{counts[t.id]}</span>}
                        </a>
                    ))}
                    {/* Helper management is its own page, not a section of this one */}
                    <Link href="/admin/helpers" className={styles.tab}>Helpers</Link>
                </nav>
            }
        >
            <section
                ref={sectionHeader}
                id={tab}
                tabIndex={-1}
                aria-labelledby="admin-section-heading"
                className={`${base.greeting} ${styles.dashboardHeading}`}
            >
                <h1 id="admin-section-heading" className={tab === "overview" ? undefined : base.srOnly}>{active.label}</h1>
                <div className={styles.dashboardTools}>
                    <div className={styles.search} role="search" aria-label={tab === "overview" ? "All booking queues" : active.label}>
                        <label htmlFor="admin-booking-search" className={base.srOnly}>
                            {tab === "overview" ? "Search all bookings" : tab === "extra-bills" ? "Search extra bills" : "Search this queue"}
                        </label>
                        <div className={styles.searchField}>
                            <SearchIcon size={16}/>
                            <input
                                id="admin-booking-search"
                                ref={searchInput}
                                type="search"
                                placeholder="Name, place or reference"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                            />
                            {query && (
                                <button type="button" onClick={() => { setQuery(""); searchInput.current?.focus(); }} aria-label="Clear search">Clear</button>
                            )}
                        </div>
                    </div>
                    <button type="button" className={base.btnOutline} aria-disabled={refreshing} onClick={() => { if (!refreshing) reloadAll(); }}>
                        {refreshing ? "Refreshing…" : "Refresh"}
                    </button>
                </div>
                {tab === "history" && (
                    <label className={styles.historyFilter}>
                        <span>Status</span>
                        <select value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value as HistoryStatus)}>
                            <option value="all">All history statuses</option>
                            {HISTORY_STATUSES.map((status) => (
                                <option key={status} value={status}>{status === "completed" ? "Completed" : statusOf(status).label}</option>
                            ))}
                        </select>
                    </label>
                )}
            </section>

            {loadErrors.map(({ source, message }) => message && (
                <p key={source} className={`${styles.notice} ${styles.noticeBad}`} role="alert">{source} could not be refreshed. {message}</p>
            ))}
            <NoticeBar notice={notice}/>

            {showAllResults && (
                <section className={styles.searchResults} aria-labelledby="admin-results-heading">
                    <h2 id="admin-results-heading" className={base.cardTitle}>Search results</h2>
                    <BookingSection rows={allBookings} from="overview" query={search} empty="No bookings." error={dashboard.error}/>
                    <ExtraBills bills={extraBills} from="overview" query={search} error={bills.error} showHeading busy={busy} run={run}/>
                </section>
            )}

            {tab === "overview" && (
                <section className={base.card} aria-labelledby="alerts">
                    <div className={base.cardHead}>
                        <h2 id="alerts" ref={alertsHeading} tabIndex={-1} className={`${base.cardTitle} ${styles.anchorHeading}`}>Open alerts</h2>
                        {openAlerts && <span className={base.count}>{openAlerts.length}</span>}
                    </div>
                    {!openAlerts && !alerts.error && <p className={base.muted} role="status">Loading alerts…</p>}
                    {openAlerts?.length === 0 && <p className={base.muted}>No open alerts.</p>}
                    {openAlerts && openAlerts.length > 0 && (
                        <ul className={styles.alertList}>
                            {openAlerts.map((a) => <AlertItem key={a.alertId} alert={a} busy={busy} run={run}/>)}
                        </ul>
                    )}
                </section>
            )}

            {queue && (
                <BookingSection
                    key={tab === "history" ? historyStatus : tab}
                    rows={filteredRows}
                    from={tab}
                    query={search}
                    empty={queue.empty}
                    error={dashboard.error}
                    sort={sort}
                />
            )}
            {tab === "extra-bills" && (
                <ExtraBills
                    bills={extraBills}
                    from="extra-bills"
                    bookingSummaries={data?.extra_bills}
                    query={search}
                    error={bills.error}
                    showHeading={false}
                    sort={sort}
                    busy={busy}
                    run={run}
                />
            )}
        </AdminShell>
    );
}
