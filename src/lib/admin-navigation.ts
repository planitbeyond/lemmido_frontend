export const ADMIN_TABS = [
    { id: "overview", label: "Dashboard" },
    { id: "to-approve", label: "To be approved" },
    { id: "awaiting", label: "Awaiting customer" },
    { id: "approved", label: "Approved" },
    { id: "extra-bills", label: "Extra bills" },
    { id: "history", label: "Booking history" },
] as const;

export type AdminTabId = (typeof ADMIN_TABS)[number]["id"];
export type BookingOrigin = AdminTabId | "alerts";

export function getBookingOrigin(value: string | string[] | undefined): BookingOrigin | undefined {
    if (value === "completed" || value === "cancelled") return "history";
    return value === "alerts" ? value : ADMIN_TABS.find((tab) => tab.id === value)?.id;
}

export function bookingHref(bookingId: string, origin?: BookingOrigin) {
    const path = `/admin/bookings/${encodeURIComponent(bookingId)}`;
    return origin ? `${path}?from=${origin}` : path;
}

export function bookingReturnHref(origin?: BookingOrigin) {
    return origin ? `/admin#${origin}` : "/admin";
}
