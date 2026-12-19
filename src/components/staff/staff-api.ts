"use client";

// Calls the API service (lemmido_backend/apps/api) as the signed-in staff member, with
// the short-lived token from /api/rt-token. The API checks the role on every call.

export type ApiResult<T> = { data: T; error?: undefined } | { data?: undefined; error: string; status: number };

export async function staffApi<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<ApiResult<T>> {
    try {
        const tokenRes = await fetch("/api/rt-token", { signal: init?.signal });
        if (!tokenRes.ok) return { error: "Your session has ended. Please sign in again.", status: 401 };
        const { token } = (await tokenRes.json()) as { token: string };
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
            method: init?.method ?? "GET",
            headers: {
                authorization: `Bearer ${token}`,
                ...(init?.body !== undefined ? { "content-type": "application/json" } : {}),
            },
            body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
            signal: init?.signal,
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
            const message = body?.error?.message ?? (typeof body?.error === "string" ? body.error : null);
            return { error: message ?? `Something went wrong (HTTP ${res.status}).`, status: res.status };
        }
        return { data: body as T };
    } catch (error) {
        if ((error as Error)?.name === "AbortError") return { error: "aborted", status: 0 };
        return { error: "Couldn't reach the server. Check your connection and try again.", status: 0 };
    }
}

// "airport_transfer" → "Airport transfer"
export function serviceLabel(serviceType: string | null | undefined) {
    if (!serviceType) return "Booking";
    const text = serviceType.replace(/_/g, " ");
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// Booking statuses in the same words as the booking timeline (dashboard/status-blocks.tsx);
// anything else as plain text: "running_over" → "Running over"
const STATUS_LABELS: Record<string, string> = {
    pending_approval: "Needs a quote",
    awaiting_payment: "Awaiting payment",
    quoted: "Quote sent",
    accepted: "Quote accepted",
    denied: "Not accepted",
    declined: "Quote declined",
};

export function statusLabel(status: string) {
    return STATUS_LABELS[status] ?? serviceLabel(status);
}

export function formatWhen(iso: string | null | undefined) {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
