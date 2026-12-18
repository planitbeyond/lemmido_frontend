"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AdminAlert, BookingDetail, ResolvedAlert } from "../../lib/admin-api";
import { bookingHref, bookingReturnHref, type BookingOrigin } from "../../lib/admin-navigation";
import { ArrowRightIcon, ClockIcon, PinIcon } from "../dashboard/dashboard-icons";
import base from "../dashboard/dashboard.module.css";
import CustomerCard from "../dashboard/customer-card";
import { JobTracking } from "./admin-booking-progress";
import { BookingStatusBlock, LiveProgressBlock } from "../dashboard/status-blocks";
import bookingStyles from "./admin-booking.module.css";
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
    serviceTitle,
    statusOf,
    useAdminAction,
    useAdminData,
} from "./admin-shared";

const MANAGEABLE_STATUSES = ["quoted", "accepted", "confirmed"];
const CLOSED_STATUSES = ["cancelled", "expired", "denied", "declined"];
const REFUND_LABELS = { refunded: "Refunded", returned: "Returned by Razorpay (never taken)", due: "Due: not sent yet" } as const;
const AIRPORT_NAMES = {
    cok: "Cochin International Airport (COK)",
    trv: "Trivandrum International Airport (TRV)",
};

type Booking = BookingDetail["booking"];
type Run = ReturnType<typeof useAdminAction>["run"];

function scheduledTimePassed(b: Booking, now: number) {
    return b.jobStatus === "scheduled" && Date.parse(b.endsAt) <= now;
}

function helperHoldEnded(b: Booking, now: number) {
    return b.approvalMode === "admin"
        && (b.approvalStatus === "quoted" || b.approvalStatus === "accepted")
        && Boolean(b.payBy && Date.parse(b.payBy) <= now);
}

function toMinorUnits(amount: string) {
    const minorUnits = Math.round(Number(amount) * 100);
    return Number.isFinite(minorUnits) && minorUnits > 0 ? minorUnits : null;
}

function ApproveForm({ booking, busy, run }: { booking: Booking; busy: boolean; run: Run }) {
    const [amount, setAmount] = useState("");
    const [helperId, setHelperId] = useState("");
    const [rate, setRate] = useState("");
    // Only the backend knows whether the service has an hourly rate: it asks for one when it doesn't
    const [needsRate, setNeedsRate] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const quoteAmount = toMinorUnits(amount);
    const overrunRate = toMinorUnits(rate);

    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!quoteAmount || !helperId || (needsRate && !overrunRate)) return;
                const failure = await run(`/bookings/${encodeURIComponent(booking.bookingId)}/approve`, "Booking approved and quote saved.", {
                    quote_amount: quoteAmount,
                    currency: booking.currency,
                    helper_id: helperId,
                    ...(needsRate ? { overrun_rate: overrunRate } : {}),
                });
                if (failure?.code === "OVERRUN_RATE_REQUIRED") setNeedsRate(true);
                if (failure) setRefresh((n) => n + 1);
            }}
        >
            <label className={styles.field}>
                <span>Quote amount ({booking.currency})</span>
                <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1500"/>
                {quoteAmount !== null && <small>The customer is quoted {formatMoney(quoteAmount, booking.currency)}</small>}
            </label>
            {needsRate && (
                <label className={styles.field}>
                    <span>Extra-time rate per hour ({booking.currency})</span>
                    <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={rate} onChange={(e) => setRate(e.target.value)} placeholder="300"/>
                </label>
            )}
            <HelperSelect bookingId={booking.bookingId} value={helperId} onChange={setHelperId} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !quoteAmount || !helperId || (needsRate && !overrunRate)}>
                Approve and send quote
            </button>
        </form>
    );
}

function ChangeHelperForm({ bookingId, currentId, busy, run }: { bookingId: string; currentId: string | undefined; busy: boolean; run: Run }) {
    const [helperId, setHelperId] = useState("");
    const [refresh, setRefresh] = useState(0);
    return (
        <form
            className={styles.form}
            onSubmit={async (e) => {
                e.preventDefault();
                if (!helperId) return;
                const failure = await run(`/bookings/${encodeURIComponent(bookingId)}/change-helper`, "Helper changed.", { helper_id: helperId });
                if (failure) setRefresh((n) => n + 1);
                else setHelperId("");
            }}
        >
            <HelperSelect bookingId={bookingId} value={helperId} onChange={setHelperId} excludeId={currentId} refresh={refresh}/>
            <button type="submit" className={base.btnRed} disabled={busy || !helperId}>
                {currentId ? "Change helper" : "Assign helper"}
            </button>
        </form>
    );
}

// A closed booking whose payment was taken and hasn't gone back yet: an admin can
// refund it in full (POST /admin/bookings/:id/refund). Open bookings are refunded by
// cancelling them instead.
function canRefund(b: Booking) {
    return CLOSED_STATUSES.includes(b.approvalStatus)
        && b.paymentStatus !== "unpaid"
        && b.refund !== "refunded"
        && b.refund !== "returned";
}

// Refund in full, with an optional note kept on the payment (not shown to the customer)
function RefundForm({ booking: b, busy, run }: { booking: Booking; busy: boolean; run: Run }) {
    const [reason, setReason] = useState("");
    const [asking, setAsking] = useState(false);
    const amount = formatMoney(b.quoteAmount, b.currency);
    const retry = b.refund === "due";
    return (
        <form
            className={styles.form}
            onSubmit={(e) => {
                e.preventDefault();
                if (!asking) return setAsking(true);
                setAsking(false);
                void run(
                    `/bookings/${encodeURIComponent(b.bookingId)}/refund`,
                    `Refund of ${amount} sent through Razorpay.`,
                    reason.trim() ? { reason: reason.trim() } : {},
                );
            }}
        >
            <p className={base.muted}>
                {retry
                    ? "An earlier refund didn't go through. It's retried automatically every 10 minutes, or you can try now."
                    : `Sends the full ${amount} back to the customer through Razorpay.`}
            </p>
            <label className={styles.field}>
                <span>Note (optional, kept on the payment)</span>
                <input type="text" maxLength={250} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Refunded by Lemmido"/>
            </label>
            {asking ? (
                <span className={styles.confirm}>
                    <span>Refund {amount}? This can&apos;t be undone.</span>
                    <button type="submit" className={base.btnSmall} disabled={busy}>Yes, refund</button>
                    <button type="button" className={base.btnSmall} onClick={() => setAsking(false)}>No</button>
                </span>
            ) : (
                <button type="submit" className={base.btnOutline} disabled={busy}>
                    {retry ? "Retry refund" : `Refund ${amount}`}
                </button>
            )}
        </form>
    );
}

function Actions({ detail, now, busy, run }: { detail: BookingDetail; now: number; busy: boolean; run: Run }) {
    const b = detail.booking;
    const path = `/bookings/${encodeURIComponent(b.bookingId)}`;
    const pending = b.approvalStatus === "pending_approval";
    const completed = b.jobStatus === "completed";
    const canCancel = MANAGEABLE_STATUSES.includes(b.approvalStatus) && !completed;
    const canChange = canCancel && !scheduledTimePassed(b, now) && !helperHoldEnded(b, now);
    const billDue = b.overrunStatus === "due";
    const refundable = canRefund(b);

    if (!pending && !canCancel && !billDue && !refundable) return null;

    return (
        <section className={base.card} aria-labelledby="actions-heading">
            <h2 id="actions-heading" className={base.cardTitle}>Booking actions</h2>
            {pending && (
                <>
                    {Date.parse(b.confirmBy) <= now ? (
                        <p className={base.muted}>The approval deadline passed on {formatWhen(b.confirmBy)}.</p>
                    ) : (
                        <ApproveForm booking={b} busy={busy} run={run}/>
                    )}
                    <details className={bookingStyles.secondaryAction}>
                        <summary>Deny request</summary>
                        <ReasonForm label="Reason" submit="Deny request" busy={busy}
                            onSubmit={(reason) => void run(`${path}/deny`, "Request denied.", { denial_reason: reason })}/>
                    </details>
                </>
            )}
            {canChange && <ChangeHelperForm bookingId={b.bookingId} currentId={detail.helper?.id} busy={busy} run={run}/>}
            {canCancel && (
                <details className={bookingStyles.secondaryAction}>
                    <summary>Cancel booking</summary>
                    <ReasonForm label="Cancellation reason" submit="Cancel booking" busy={busy}
                        onSubmit={(reason) => void run(`${path}/cancel`, "Booking cancelled.", { cancellation_reason: reason })}/>
                </details>
            )}
            {billDue && (
                <div className={bookingStyles.billAction}>
                    <p><strong>Extra bill due</strong> · {formatMoney(b.overrunAmount, b.currency)}</p>
                    <div className={styles.actions}>
                        <ConfirmButton label="Waive bill" question="Waive this bill?" busy={busy}
                            onConfirm={() => void run(`${path}/waive-extra-bill`, "Extra bill waived.")}/>
                    </div>
                </div>
            )}
            {refundable && (
                <details className={bookingStyles.secondaryAction} open={b.refund === "due"}>
                    <summary>{b.refund === "due" ? "Refund due" : "Refund payment"}</summary>
                    <RefundForm booking={b} busy={busy} run={run}/>
                </details>
            )}
        </section>
    );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt>{label}</dt>
            <dd>{children}</dd>
        </div>
    );
}

function TripDetails({ booking: b, from }: { booking: Booking; from?: BookingOrigin }) {
    const airportTransfer = b.serviceType === "airport_transfer";
    const showDistance = b.distanceKm != null || airportTransfer || b.serviceType === "driver" || b.serviceType === "companion";
    const distance = b.distanceKm != null && b.distanceKm.trim() ? Number(b.distanceKm) : NaN;
    const distanceLabel = Number.isFinite(distance) && distance >= 0
        ? `${distance.toLocaleString("en-IN", { maximumFractionDigits: 2 })} km`
        : "Unavailable";
    const direction = b.airportDirection === "to_airport" ? "To the airport"
        : b.airportDirection === "from_airport" ? "From the airport" : null;
    const linkedLegLabel = b.airportDirection === "to_airport" ? "View return leg"
        : b.airportDirection === "from_airport" ? "View outbound leg" : "View linked booking";

    return (
        <section className={base.card} aria-labelledby="trip-heading">
            <h2 id="trip-heading" className={base.cardTitle}>{showDistance ? "Trip details" : "Appointment details"}</h2>
            <dl className={bookingStyles.route}>
                {b.pickup && <Fact label="Pickup">{b.pickup}</Fact>}
                <Fact label={b.pickup ? "Destination" : "Location"}>{b.destination}</Fact>
            </dl>
            <dl className={bookingStyles.facts}>
                {showDistance && <Fact label="Trip distance">{distanceLabel}</Fact>}
                <Fact label="Helper time, base to base">{Number(b.effortHrs)} h</Fact>
                <Fact label="Helper starts">{formatWhen(b.jobStartsAt)}</Fact>
                <Fact label="Helper due back">{formatWhen(b.endsAt)}</Fact>
                {b.expectedEndAt && b.jobStatus === "running_over" && <Fact label="Expected back">{formatWhen(b.expectedEndAt)}</Fact>}
                {b.completedAt && <Fact label="Completed">{formatWhen(b.completedAt)}</Fact>}
                {b.vehicleSource && <Fact label="Vehicle">{b.vehicleSource === "customer" ? "Customer’s vehicle" : "Lemmido vehicle"}</Fact>}
                {direction && <Fact label="Transfer direction">{direction}</Fact>}
                {b.airport && AIRPORT_NAMES[b.airport] && <Fact label="Airport">{AIRPORT_NAMES[b.airport]}</Fact>}
            </dl>
            {airportTransfer && b.linkedBookingId && (
                <Link href={bookingHref(b.linkedBookingId, from)} className={bookingStyles.relatedBooking}>
                    <span>{linkedLegLabel}<small>{b.linkedBookingId}</small></span>
                    <ArrowRightIcon size={18}/>
                </Link>
            )}
            {b.description && (
                <div className={bookingStyles.bookingNote}>
                    <h3>Customer notes</h3>
                    <p className={styles.notes}>{b.description}</p>
                </div>
            )}
        </section>
    );
}

// The customer's card (as on the helper's job page), then the helper's contact
function Contacts({ customer, helper }: Pick<BookingDetail, "customer" | "helper">) {
    return (
        <>
        {customer && <CustomerCard customer={customer}/>}
        <section className={base.card} aria-labelledby="contacts-heading">
            <h2 id="contacts-heading" className={base.cardTitle}>Helper</h2>
            <dl className={bookingStyles.facts}>
                <Fact label="Helper">
                    {helper ? helper.name || helper.id : "Not assigned"}
                    {helper?.phoneNumber && <a href={`tel:${helper.phoneNumber}`}>{helper.phoneNumber}</a>}
                </Fact>
            </dl>
        </section>
        </>
    );
}

function PaymentDetails({ booking: b }: { booking: Booking }) {
    const paymentLabel = b.paymentStatus === "paid" ? "Paid" : b.paymentStatus === "late" ? "Payment late" : "Unpaid";
    const billLabel = b.overrunStatus === "due" ? "Due" : b.overrunStatus === "paid" ? "Paid" : b.overrunStatus === "waived" ? "Waived" : null;

    return (
        <section className={base.card} aria-labelledby="payment-heading">
            <h2 id="payment-heading" className={base.cardTitle}>Quote and payment</h2>
            <div className={bookingStyles.paymentSummary}>
                <strong>{formatMoney(b.quoteAmount, b.currency)}</strong>
                <Pill tone={b.paymentStatus === "paid" ? "green" : "amber"}>{paymentLabel}</Pill>
            </div>
            <dl className={bookingStyles.facts}>
                {b.refund && <Fact label="Refund">{REFUND_LABELS[b.refund]}</Fact>}
                <Fact label="Extra-time rate">{b.overrunRate > 0 ? `${formatMoney(b.overrunRate, b.currency)} / h` : "Not set"}</Fact>
                {billLabel && (
                    <Fact label="Extra bill">
                        {b.overrunAmount === null ? billLabel : `${formatMoney(b.overrunAmount, b.currency)} · ${billLabel}`}
                        {b.overrunHrs && <small>{Number(b.overrunHrs)} h extra</small>}
                    </Fact>
                )}
                <Fact label="Confirmation deadline">{formatWhen(b.confirmBy)}</Fact>
                {b.payBy && <Fact label="Helper hold deadline">{formatWhen(b.payBy)}</Fact>}
                <Fact label="Approval method">{b.approvalMode === "admin" ? "Admin quote" : "Automatic"}</Fact>
                <Fact label="Requested">{formatWhen(b.createdAt)}</Fact>
            </dl>
        </section>
    );
}

export default function AdminBooking({ bookingId, adminName, from }: { bookingId: string; adminName: string; from?: BookingOrigin }) {
    const id = encodeURIComponent(bookingId);
    const detail = useAdminData<BookingDetail>(`/bookings/${id}`, 15_000);
    const history = useAdminData<{ alerts: ResolvedAlert[] }>(`/bookings/${id}/alerts`);
    const alerts = useAdminData<{ alerts: AdminAlert[] }>("/alerts", 30 * 1000);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 15_000);
        return () => window.clearInterval(interval);
    }, []);

    const { busy, notice, run } = useAdminAction(() => {
        detail.reload();
        history.reload();
        alerts.reload();
    });

    const b = detail.data?.booking;
    const helperId = detail.data?.helper?.id;
    const showProgress = b?.approvalStatus === "confirmed" || Boolean(b?.jobStage) || b?.stages?.some((stage) => stage.at);
    const showTracking = Boolean(b && helperId && b.approvalStatus === "confirmed"
        && b.jobStatus !== "completed" && !scheduledTimePassed(b, now));
    const needsReview = b?.approvalStatus === "confirmed" && scheduledTimePassed(b, now);
    const status = b && (needsReview ? { label: "Needs review", tone: "amber" as const } : statusOf(b.approvalStatus, b.jobStatus));
    // Open alerts about this booking, or naming it as the appointment at risk
    const related = (alerts.data?.alerts ?? []).filter(
        (a) => a.booking.bookingId === bookingId || a.nextBooking?.bookingId === bookingId,
    );

    return (
        <AdminShell adminName={adminName} alertCount={alerts.data?.alerts.length}>
            <Link href={bookingReturnHref(from)} replace className={bookingStyles.backLink}>
                <ArrowRightIcon size={15}/>Back
            </Link>
            {!detail.data && !detail.error && <p className={base.muted}>Loading the booking…</p>}
            {detail.error && <p className={`${styles.notice} ${styles.noticeBad}`} role="alert">{detail.error}</p>}
            <NoticeBar notice={notice}/>
            {detail.data && b && status && (
                <>
                    <header className={bookingStyles.heading}>
                        <div className={bookingStyles.headingTop}>
                            <span className={bookingStyles.bookingId}>{b.bookingId}</span>
                            <Pill tone={status.tone}>{status.label}</Pill>
                        </div>
                        <h1>{b.serviceType === "airport_transfer" ? "Airport transfer" : serviceTitle(b.serviceType)}</h1>
                        <div className={bookingStyles.headingMeta}>
                            <time dateTime={b.dateTime}><ClockIcon size={17}/>{formatWhen(b.dateTime)}</time>
                            <span><PinIcon size={17}/>{b.destination}</span>
                        </div>
                    </header>
                    {needsReview && (
                        <div className={bookingStyles.statusNotice}>
                            <strong>Scheduled time passed · Job never started</strong>
                            <p>The helper can no longer be changed for this booking.</p>
                        </div>
                    )}
                    {helperHoldEnded(b, now) && (
                        <div className={bookingStyles.statusNotice}>
                            <strong>Helper hold ended</strong>
                            <p>Availability is checked again when the customer pays.</p>
                        </div>
                    )}
                    {(b.denialReason || b.cancellationReason) && (
                        <div className={bookingStyles.statusNotice}>
                            <strong>{b.cancellationReason ? "Cancellation reason" : "Denial reason"}</strong>
                            <p>{b.cancellationReason || b.denialReason}</p>
                        </div>
                    )}
                    {related.length > 0 && (
                        <p className={`${styles.notice} ${styles.noticeBad}`}>
                            {related.length} open alert{related.length === 1 ? "" : "s"} about this booking.{" "}
                            <Link href="/admin#alerts" className={styles.link}>Go to alerts</Link>
                        </p>
                    )}
                    <div className={bookingStyles.layout}>
                        <div className={bookingStyles.column}>
                            <TripDetails booking={b} from={from}/>
                            <BookingStatusBlock
                                booking={{ ...b, jobStage: b.jobStage ?? null, stages: b.stages ?? [] }}
                                hasHelper={Boolean(helperId)}
                                viewer="admin"
                                cardClassName={base.card}
                                titleClassName={base.cardTitle}
                            />
                            {showProgress && (
                                <LiveProgressBlock
                                    booking={{ ...b, jobStage: b.jobStage ?? null, stages: b.stages ?? [] }}
                                    cardClassName={base.card}
                                    titleClassName={base.cardTitle}
                                />
                            )}
                            {showTracking && <JobTracking key={helperId} booking={b} now={now}/>}
                            <Contacts customer={detail.data.customer} helper={detail.data.helper}/>
                        </div>
                        <div className={bookingStyles.column}>
                            <Actions detail={detail.data} now={now} busy={busy} run={run}/>
                            <PaymentDetails booking={b}/>
                        </div>
                    </div>
                    <section className={base.card} aria-labelledby="history-heading">
                        <h2 id="history-heading" className={base.cardTitle}>Alert history</h2>
                        {!history.data && <p className={base.muted}>{history.error ?? "Loading…"}</p>}
                        {history.data?.alerts.length === 0 && <p className={base.muted}>No resolved alerts for this booking.</p>}
                        {history.data && history.data.alerts.length > 0 && (
                            <ul className={base.rows}>
                                {history.data.alerts.map((a) => (
                                    <li key={a.alertId}>
                                        <p>{a.message}</p>
                                        <p className={base.muted}>
                                            {a.resolution?.replace(/_/g, " ") ?? "Resolved"} by {a.resolvedByName || "the system"} · {formatWhen(a.resolvedAt)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </AdminShell>
    );
}
