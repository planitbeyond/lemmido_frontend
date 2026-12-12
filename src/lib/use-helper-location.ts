"use client";

import { useEffect, useState } from "react";

export type Live = { lat: number; lng: number; timestamp: number };
export const LOCATION_STALE_MS = 2 * 60 * 1000;
const RECONNECT_MS = 5000;

export function useHelperLocation(token: string | null | undefined) {
    const [fix, setFix] = useState<{ token: string; location: Live } | null>(null);
    const [connectedToken, setConnectedToken] = useState<string | null>(null);

    useEffect(() => {
        const endpoint = process.env.NEXT_PUBLIC_REALTIME_URL;
        if (!token || !endpoint) return;

        let url: URL;
        try {
            url = new URL(endpoint);
            if (url.protocol !== "ws:" && url.protocol !== "wss:") return;
            url.searchParams.set("token", token);
        } catch {
            return;
        }

        let socket: WebSocket | undefined;
        let retry: ReturnType<typeof setTimeout> | undefined;
        const connect = () => {
            try {
                socket = new WebSocket(url);
            } catch {
                setConnectedToken(null);
                return;
            }
            socket.onopen = () => setConnectedToken(token);
            socket.onmessage = (event) => {
                try {
                    const message = JSON.parse(String(event.data));
                    if (message?.type !== "location" || !Number.isFinite(message.lat)
                        || !Number.isFinite(message.lng) || !Number.isFinite(message.timestamp)
                        || Math.abs(message.timestamp) > 8.64e15) return;
                    const { lat, lng, timestamp } = message;
                    setFix({ token, location: { lat, lng, timestamp } });
                } catch {
                    // The feed can also send messages unrelated to location.
                }
            };
            socket.onclose = () => {
                setConnectedToken(null);
                retry = setTimeout(connect, RECONNECT_MS);
            };
        };

        connect();
        return () => {
            clearTimeout(retry);
            if (!socket) return;
            socket.onopen = null;
            socket.onmessage = null;
            socket.onclose = null;
            socket.close();
        };
    }, [token]);

    return {
        live: fix && fix.token === token ? fix.location : null,
        connected: Boolean(token && connectedToken === token),
    };
}
