"use client";

import { useEffect, useRef, useState } from "react";
import { authClient } from "../lib/auth-client";
import { payForBooking } from "../lib/payment";

type Props = {
    bookingId: string;
    label: string;
    className: string;
    errorClassName: string;
    // What to pay: the booking (default) or its extra bill for a job that ran over
    kind?: "booking" | "overrun";
    // Open the checkout straight away; the button is then for trying again
    autoStart?: boolean;
    // The booking is confirmed
    onSettled: () => void;
    // Whether no payment is under way, so the customer may leave the page or change the booking
    onReadyChange?: (ready: boolean) => void;
    // Other things to do instead of paying; gone while a payment is under way
    children?: React.ReactNode;
};

// Opens Razorpay's checkout for a booking and waits until it's confirmed
export default function PayButton({ bookingId, label, className, errorClassName, kind = "booking", autoStart = false, onSettled, onReadyChange, children }: Props) {
    const { data: session } = authClient.useSession();
    const [state, setState] = useState<"ready" | "busy" | "processing">(autoStart ? "busy" : "ready");
    const [error, setError] = useState("");

    async function checkout() {
        try {
            const result = await payForBooking(bookingId, { name: session?.user.name, email: session?.user.email }, kind);
            if (result === "confirmed") {
                // Stays busy until the page moves on: there's nothing left to pay or change
                onSettled();
                return;
            }
            setState(result === "processing" ? "processing" : "ready");
        } catch (payError) {
            setError((payError as Error).message);
            setState("ready");
        }
    }

    function pay() {
        setError("");
        setState("busy");
        checkout();
    }

    useEffect(() => {
        onReadyChange?.(state === "ready");
        return () => onReadyChange?.(false);
    }, [state, onReadyChange]);

    // Once only: React runs effects twice in development
    const started = useRef(false);
    useEffect(() => {
        if (!autoStart || started.current) return;
        started.current = true;
        checkout();
    });

    // No button, so nobody pays twice while the first payment is being confirmed
    if (state === "processing") {
        return <p role="status">We&apos;re confirming your payment. It&apos;ll show in your dashboard in a few minutes.</p>;
    }
    return (
        <div>
            <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 12 }}>
                <button type="button" className={className} onClick={pay} disabled={state === "busy"}>
                    {state === "busy" ? "Please wait…" : label}
                </button>
                {state === "ready" && children}
            </div>
            {error && <p role="alert" className={errorClassName} style={{ marginTop: 12 }}>{error}</p>}
        </div>
    );
}
