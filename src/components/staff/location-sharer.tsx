"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./staff.module.css";

type Status = "idle" | "connecting" | "live" | "error";

const STATUS_TEXT: Record<Status, string> = {
    idle: "Not sharing your location",
    connecting: "Connecting…",
    live: "Sharing your live location with the customer",
    error: "Couldn't share your location. Check location permission and try again.",
};

// Sends the helper's live location to the realtime service (apps/realtime), which
// passes it on to the customer watching this helper on their booking. `onLocation` gets
// each position too (null once sharing stops), for the helper's own map.
export default function LocationSharer({ onLocation }: { onLocation?: (live: { lat: number; lng: number; timestamp: number } | null) => void } = {}) {
    const [status, setStatus] = useState<Status>("idle");
    const [last, setLast] = useState<{ lat: number; lng: number } | null>(null);

    const wsRef = useRef<WebSocket | null>(null);
    const onLocationRef = useRef(onLocation);
    useEffect(() => {
        onLocationRef.current = onLocation;
    });
    const watchRef = useRef<number | null>(null);

    function stop() {
        if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
        wsRef.current?.close();
        wsRef.current = null;
        onLocationRef.current?.(null);
    }

    // Stops sharing when the helper leaves the page
    useEffect(() => stop, []);

    async function start() {
        setStatus("connecting");
        try {
            const res = await fetch("/api/rt-token");
            if (!res.ok) throw new Error("not signed in");
            const { token } = await res.json();

            const ws = new WebSocket(`${process.env.NEXT_PUBLIC_REALTIME_URL}?token=${token}`);
            wsRef.current = ws;
            ws.onopen = () => setStatus("live");
            ws.onclose = () => setStatus((s) => (s === "error" ? s : "idle"));
            ws.onerror = () => setStatus("error");

            watchRef.current = navigator.geolocation.watchPosition(
                (pos) => {
                    const { latitude: lat, longitude: lng } = pos.coords;
                    const timestamp = Date.now();
                    setLast({ lat, lng });
                    onLocationRef.current?.({ lat, lng, timestamp });
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: "location", lat, lng, timestamp }));
                    }
                },
                () => setStatus("error"),
                { enableHighAccuracy: true },
            );
        } catch {
            setStatus("error");
        }
    }

    return (
        <div className={styles.form}>
            <p role="status" className={status === "error" ? styles.error : styles.muted}>
                {STATUS_TEXT[status]}
                {status === "live" && last && ` (${last.lat.toFixed(5)}, ${last.lng.toFixed(5)})`}
            </p>
            <div className={styles.actions}>
                {status === "live" || status === "connecting" ? (
                    <button type="button" className={styles.ghostButton} onClick={stop}>Stop sharing</button>
                ) : (
                    <button type="button" className={styles.ghostButton} onClick={start}>Share location</button>
                )}
            </div>
        </div>
    );
}
