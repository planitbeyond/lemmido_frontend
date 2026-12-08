"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatMoney } from "../../lib/currency";
import { formatWhen, serviceLabel, staffApi, statusLabel } from "./staff-api";
import styles from "./staff.module.css";

// One row of GET /admin/dashboard
type Summary = {
    bookingId: string;
    serviceType: string;
    dateTime: string;
    destination: string;
    approvalStatus: string;
    jobStatus: string;
    overrunStatus: string;
    quoteAmount: number | null;
    currency: string;
    customerName: string | null;
    customerPhone: string | null;
    helperName: string | null;
};

type Dashboard = {
    approved: Summary[];
    to_be_approved: Summary[];
    awaiting_customer: Summary[];
    cancelled: Summary[];
    extra_bills: Summary[];
    open_alert_count: number;
};

type Alert = {
    alertId: string;
    kind: string;
    message: string;
    createdAt: string;
    booking: { bookingId: string; serviceType: string; dateTime: string; customerName: string | null; helperName: string | null };
};

const SECTIONS = [
    { key: "to_be_approved", label: "To approve" },
    { key: "awaiting_customer", label: "Awaiting customer" },
    { key: "approved", label: "Confirmed" },
    { key: "extra_bills", label: "Extra bills" },
    { key: "cancelled", label: "Cancelled" },
] as const;

type SectionKey = (typeof SECTIONS)[number]["key"];

export default function AdminOverview() {
    const [dashboard, setDashboard] = useState<Dashboard | null>(null);
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [section, setSection] = useState<SectionKey>("to_be_approved");

    useEffect(() => {
        const controller = new AbortController();
        (async () => {
            const [d, a] = await Promise.all([
                staffApi<Dashboard>("/admin/dashboard", { signal: controller.signal }),
                staffApi<{ alerts: Alert[] }>("/admin/alerts", { signal: controller.signal }),
            ]);
            if (controller.signal.aborted) return;
            if (d.error) return setError(d.error);
            setDashboard(d.data!);
            setAlerts(a.data?.alerts ?? []);
        })();
        return () => controller.abort();
    }, []);

    const rows = dashboard?.[section] ?? [];

    return (
        <>
            <div className={styles.pageHead}>
                <h1>Bookings</h1>
                {dashboard && <span className={styles.muted}>{dashboard.open_alert_count} open alert{dashboard.open_alert_count === 1 ? "" : "s"}</span>}
            </div>

            {error && <p role="alert" className={styles.error}>{error}</p>}

            {alerts.length > 0 && (
                <section className={styles.card} aria-labelledby="alerts-heading">
                    <h2 id="alerts-heading">Alerts</h2>
                    <ul className={styles.rows}>
                        {alerts.map((alert) => (
                            <li key={alert.alertId}>
                                <Link href={`/admin/bookings/${alert.booking.bookingId}`} className={styles.row}>
                                    <span className={styles.rowTitle}>{alert.message}</span>
                                    <span className={`${styles.badge} ${styles.badgeWarn}`}>{statusLabel(alert.kind)}</span>
                                    <span className={styles.rowMeta}>
                                        {alert.booking.bookingId} · {serviceLabel(alert.booking.serviceType)} · {formatWhen(alert.booking.dateTime)}
                                        {alert.booking.helperName && ` · ${alert.booking.helperName}`}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section className={styles.card} aria-label="Bookings by status">
                <div className={styles.tabs} role="group" aria-label="Show">
                    {SECTIONS.map((s) => (
                        <button
                            key={s.key}
                            type="button"
                            className={styles.tab}
                            aria-pressed={section === s.key}
                            onClick={() => setSection(s.key)}
                        >
                            {s.label}
                            {dashboard && <span className={styles.count}>{dashboard[s.key].length}</span>}
                        </button>
                    ))}
                </div>

                {!dashboard && !error && <p className={styles.muted}>Loading bookings…</p>}
                {dashboard && rows.length === 0 && <p className={styles.muted}>Nothing here.</p>}
                {rows.length > 0 && (
                    <ul className={styles.rows}>
                        {rows.map((b) => (
                            <li key={b.bookingId}>
                                <Link href={`/admin/bookings/${b.bookingId}`} className={styles.row}>
                                    <span className={styles.rowTitle}>
                                        {serviceLabel(b.serviceType)} · {b.customerName ?? "Unknown customer"}
                                    </span>
                                    <span className={styles.badge}>{statusLabel(b.approvalStatus)}</span>
                                    <span className={styles.rowMeta}>
                                        {b.bookingId} · {formatWhen(b.dateTime)} · {b.destination}
                                        {b.helperName ? ` · Helper: ${b.helperName}` : " · No helper"}
                                        {b.quoteAmount !== null && ` · ${formatMoney(b.quoteAmount, b.currency)}`}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}
