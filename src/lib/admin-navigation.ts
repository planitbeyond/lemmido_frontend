export const ADMIN_TABS = [
    { id: "overview", label: "Dashboard" },
    { id: "to-approve", label: "To be approved" },
    { id: "awaiting", label: "Awaiting customer" },
    { id: "approved", label: "Approved" },
    { id: "extra-bills", label: "Extra bills" },
    { id: "history", label: "Booking history" },
] as const;

export type AdminTabId = (typeof ADMIN_TABS)[number]["id"];
export type TimelineOrigin = { helperId: string; start: string; end: string; job: string };
export type BookingOrigin = AdminTabId | "alerts" | TimelineOrigin;
export type AdminQuery = Record<string, string | string[] | undefined>;

export function timelineOrigin(query: AdminQuery): TimelineOrigin | undefined {
    const { helperId, start, end, job } = query;
    if (typeof helperId !== "string" || !helperId || typeof job !== "string" || !job) return;
    const date = /^\d{4}-\d{2}-\d{2}$/;
    if (typeof start !== "string" || typeof end !== "string" || !date.test(start) || !date.test(end) || start > end) return;
    return { helperId, start, end, job };
}

export function getBookingOrigin(value: string | string[] | undefined): BookingOrigin | undefined {
    if (value === "completed" || value === "cancelled") return "history";
    return value === "alerts" ? value : ADMIN_TABS.find((tab) => tab.id === value)?.id;
}

export function bookingHref(bookingId: string, origin?: BookingOrigin) {
    const path = `/admin/bookings/${encodeURIComponent(bookingId)}`;
    if (typeof origin === "object") return `${path}?${new URLSearchParams({ from: "helper", ...origin })}`;
    return origin ? `${path}?from=${origin}` : path;
}

export function bookingReturnHref(origin?: BookingOrigin) {
    if (typeof origin === "object") {
        const { helperId, ...timeline } = origin;
        return `/admin/helpers/${encodeURIComponent(helperId)}?${new URLSearchParams(timeline)}`;
    }
    return origin ? `/admin#${origin}` : "/admin";
}
