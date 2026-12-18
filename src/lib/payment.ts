// Paying for a booking with Razorpay's checkout. The backend decides the amount and
// whether the booking is paid (lemmido_backend apps/api/src/routes/payments.ts).

const CHECKOUT_URL = "https://checkout.razorpay.com/v1/checkout.js";
// logo.svg on a white square, the shape of the checkout's logo slot
const LOGO_URL = "/landing/payment-logo.png";

type CheckoutResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };

type CheckoutOptions = {
    key: string;
    order_id: string;
    amount: number;
    currency: string;
    name: string;
    image?: string;
    description: string;
    prefill: { name?: string; email?: string };
    theme: { color: string };
    handler: (response: CheckoutResponse) => void;
    modal: { ondismiss: () => void };
};

type CheckoutFailure = { error?: { description?: string } };

type Checkout = {
    open: () => void;
    on: (event: "payment.failed", handler: (response: CheckoutFailure) => void) => void;
};

declare global {
    interface Window {
        Razorpay?: new (options: CheckoutOptions) => Checkout;
    }
}

function loadCheckout() {
    return new Promise<NonNullable<Window["Razorpay"]>>((resolve, reject) => {
        if (window.Razorpay) return resolve(window.Razorpay);
        const fail = () => reject(new Error("Couldn't open the payment page. Please check your connection and try again."));
        const script = document.createElement("script");
        script.src = CHECKOUT_URL;
        script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : fail());
        script.onerror = fail;
        document.head.append(script);
    });
}

// Sent as data, not a link, so it doesn't depend on Razorpay's page reaching our site.
// The checkout opens without a logo if this fails.
async function loadLogo() {
    try {
        const res = await fetch(LOGO_URL);
        if (!res.ok) return undefined;
        const blob = await res.blob();
        return await new Promise<string | undefined>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => resolve(undefined);
            reader.readAsDataURL(blob);
        });
    } catch {
        return undefined;
    }
}

// Without this the customer sees the browser's own "Failed to fetch"
async function reach(url: string, init?: RequestInit) {
    try {
        return await fetch(url, init);
    } catch {
        throw new Error("Couldn't reach Lemmido. Please check your connection and try again.");
    }
}

async function post(path: string, body: unknown) {
    // A fresh token each time: the customer may spend a while in the checkout
    const tokenRes = await reach("/api/rt-token");
    if (!tokenRes.ok) throw new Error(tokenRes.status === 401 ? "Please sign in to pay." : "Couldn't check you're signed in. Please try again.");
    const { token }: { token: string } = await tokenRes.json();
    const res = await reach(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    });
    return { res, data: await res.json().catch(() => ({})) };
}

const CONFIRM_TRIES = 3;
const CONFIRM_RETRY_MS = 2000;

// Asks again when the backend, or Razorpay behind it, can't say yet. Safe to repeat:
// the same payment is only used once. Null when the backend can't be reached.
async function confirmPayment(bookingId: string, paid: CheckoutResponse) {
    for (let tries = 1; ; tries++) {
        const answer = await post("/payments/confirm", {
            bookingId,
            orderId: paid.razorpay_order_id,
            paymentId: paid.razorpay_payment_id,
            signature: paid.razorpay_signature,
        }).catch(() => null);
        const unknown = !answer || answer.res.status === 202 || answer.res.status >= 500;
        if (!unknown || tries === CONFIRM_TRIES) return answer;
        await new Promise((resolve) => setTimeout(resolve, CONFIRM_RETRY_MS));
    }
}

// "processing": the customer has paid, but the booking isn't confirmed yet. The backend
// finishes it when Razorpay tells it about the payment.
// kind "overrun" pays the booking's extra bill for a job that ran over, instead of the booking.
export async function payForBooking(
    bookingId: string,
    customer: { name?: string; email?: string },
    kind: "booking" | "overrun" = "booking",
): Promise<"confirmed" | "processing" | "closed"> {
    const [Razorpay, image, { res, data: order }] = await Promise.all([
        loadCheckout(),
        loadLogo(),
        post("/payments/orders", { bookingId, kind }),
    ]);
    if (!res.ok) throw new Error(order.error ?? "Couldn't start the payment. Please try again.");

    const paid = await new Promise<CheckoutResponse | null>((resolve, reject) => {
        // The customer can try again inside the checkout, so a failure only counts once they close it
        let failure: string | null = null;
        const checkout = new Razorpay({
            key: order.keyId,
            order_id: order.orderId,
            amount: order.amount,
            currency: order.currency,
            // Also in the checkout's exit message, which shows a long Razorpay address without it
            name: "Lemmido",
            image,
            description: `${kind === "overrun" ? "Extra time, booking" : "Booking"} ${bookingId.replace(/^bk_/, "").slice(0, 8).toUpperCase()}`,
            prefill: customer,
            theme: { color: "#872e7c" },
            handler: resolve,
            modal: { ondismiss: () => (failure === null ? resolve(null) : reject(new Error(failure))) },
        });
        checkout.on("payment.failed", ({ error }) => {
            failure = error?.description || "The payment didn't go through. Please try again.";
        });
        checkout.open();
    });
    if (!paid) return "closed";

    const confirmation = await confirmPayment(bookingId, paid);
    if (confirmation?.data.confirmed) return "confirmed";
    if (confirmation?.res.status === 409) {
        throw new Error(`${confirmation.data.error} Any money taken will be refunded.`);
    }
    return "processing";
}
