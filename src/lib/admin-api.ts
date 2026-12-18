// The backend's /admin API (lemmido_backend/admin-api.md): its response types and
// one call function for all of it. Browser only. Amounts are minor units (paise
// for INR) and times are UTC ISO strings.

// A booking row in GET /admin/dashboard
export type BookingRow = {
    bookingId: string;
    serviceType: string | null;
    dateTime: string;
    destination: string;
    // Trip distance in km. Older bookings can be null and older API versions omit it.
    distanceKm?: string | null;
    approvalStatus: string;
    jobStatus: string;
    needsReview?: boolean;
    completedAt?: string | null;
    overrunStatus: string;
    quoteAmount: number | null;
    currency: string;
    // The helper's time base to base, as a decimal string
    effortHrs: string;
    customerName: string | null;
    customerPhone: string | null;
    helperName: string | null;
};

export type DashboardData = {
    approved: BookingRow[];
    to_be_approved: BookingRow[];
    awaiting_customer: BookingRow[];
    cancelled: BookingRow[];
    closed_history?: BookingRow[];
    extra_bills: BookingRow[];
    open_alert_count: number;
};

export type AdminAlert = {
    alertId: string;
    kind: "running_over" | "break_due" | "next_at_risk" | "job_not_started";
    message: string;
    createdAt: string;
    booking: {
        bookingId: string;
        serviceType: string;
        dateTime: string;
        destination: string;
        customerName: string | null;
        helperName: string | null;
    };
    nextBooking: { bookingId: string; dateTime: string; destination: string } | null;
};

export type ExtraBill = {
    bookingId: string;
    serviceType: string;
    dateTime: string;
    destination: string;
    overrunHrs: string | null;
    overrunAmount: number | null;
    currency: string;
    customerName: string | null;
    helperName: string | null;
};

export type BookingDetail = {
    booking: {
        bookingId: string;
        serviceType: string;
        companionPurpose: string | null;
        vehicleSource: "ours" | "customer" | null;
        airport: "cok" | "trv" | null;
        airportDirection: "to_airport" | "from_airport" | null;
        linkedBookingId: string | null;
        description: string | null;
        pickup: string | null;
        destination: string;
        distanceKm?: string | null;
        dateTime: string;
        jobStartsAt: string;
        endsAt: string;
        serviceHrs: string | null;
        effortHrs: string;
        jobStatus: string;
        jobStage?: string | null;
        stageLabel?: string | null;
        stages?: { key: string; label: string; at: string | null }[];
        expectedEndAt: string | null;
        completedAt: string | null;
        overrunRate: number;
        overrunHrs: string | null;
        overrunAmount: number | null;
        overrunStatus: string;
        approvalMode: "auto" | "admin";
        approvalStatus: string;
        quoteAmount: number | null;
        currency: string;
        confirmBy: string;
        payBy: string | null;
        paymentStatus: string;
        denialReason: string | null;
        cancellationReason: string | null;
        cancelledAt?: string | null;
        // Money going back to the customer: "refunded", "returned" (never taken) or "due" (owed, not sent yet)
        refund?: "refunded" | "returned" | "due" | null;
        createdAt: string;
    };
    customer: {
        id: string;
        name: string | null;
        email: string | null;
        phoneNumber: string | null;
        // ISO country code, e.g. "IN"
        country: string | null;
        image: string | null;
    } | null;
    helper: { id: string; name: string | null; phoneNumber: string | null } | null;
};

export type Helper = { id: string; name: string | null };

export type ResolvedAlert = {
    alertId: string;
    kind: AdminAlert["kind"];
    message: string;
    createdAt: string;
    resolvedAt: string;
    resolvedByName: string | null;
    resolution: string | null;
};

export class AdminApiError extends Error {
    constructor(public status: number, public code: string, message: string) {
        super(message);
    }
}

// Plain wording for the codes an admin can run into. Others show the backend's message.
const MESSAGES: Record<string, string> = {
    UNAUTHENTICATED: "You've been signed out. Please log in again.",
    FORBIDDEN: "Your account isn't an admin.",
    INVALID_STATUS: "This booking has changed, so that action is no longer possible.",
    HELPER_NOT_AVAILABLE: "That helper isn't free for this booking. Please pick another one.",
    HELPER_NOT_FOUND: "That helper is no longer active. Please pick another one.",
    SAME_HELPER: "That helper is already assigned.",
    CONFIRM_DEADLINE_PASSED: "It's too late to approve this booking: the deadline to confirm it has passed.",
    HOLD_ENDED: "The payment window has passed, so no helper is held. One is assigned when the customer pays.",
    JOB_ENDED: "That job is already over, so its helper can't be changed.",
    ALERT_NOT_FOUND: "This alert has already been resolved.",
    NO_NEXT_APPOINTMENT: "This alert has no next appointment.",
    REFUND_FAILED: "Razorpay couldn't make the refund just now. It's marked as due and retried automatically every 10 minutes.",
};

// One call to /admin{path}, e.g. adminFetch("/dashboard"). Throws AdminApiError.
export async function adminFetch<T>(
    path: string,
    { method = "GET", body, signal }: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
    // A short-lived token that tells the backend who is asking
    const tokenRes = await fetch("/api/rt-token", { signal });
    if (!tokenRes.ok) {
        throw new AdminApiError(tokenRes.status, "UNAUTHENTICATED", MESSAGES.UNAUTHENTICATED);
    }
    const { token }: { token: string } = await tokenRes.json();

    let res: Response;
    try {
        res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin${path}`, {
            method,
            headers: {
                authorization: `Bearer ${token}`,
                ...(body === undefined ? {} : { "content-type": "application/json" }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal,
        });
    } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        throw new AdminApiError(0, "NETWORK", "Couldn't reach the backend. Check that the API is running.");
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
        const code: string = data?.error?.code ?? "HTTP_ERROR";
        throw new AdminApiError(res.status, code, MESSAGES[code] ?? data?.error?.message ?? `HTTP ${res.status}`);
    }
    return data as T;
}
