"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Job } from "./helper-jobs";
import { staffApi } from "./staff-api";
import styles from "./staff.module.css";

// Shares the helper's live location with the realtime service (apps/realtime), which
// passes it on to the customer and admins watching the job. Runs for the whole helper
// portal, not one page, and needs no button:
//  - It starts by itself while the helper has a job under way, or one they leave base
//    for within the next hour, and stops once there's none (so never off duty).
//  - A dropped connection is retried with a fresh sign-in token, sooner and sooner
//    first, then every 30 s, and the latest position is sent again straight away.
//  - The GPS only runs while sharing, so it doesn't use the battery for nothing.
//  - Coming back to the tab (after navigating in Google Maps, or unlocking the phone)
//    reconnects at once if the phone dropped the connection meanwhile.
// The helper can pause it; that holds until they resume or the job changes.

export type Live = { lat: number; lng: number; timestamp: number };

type Status =
    | "off" // no job under way or about to start
    | "paused" // the helper paused it
    | "starting" // asking for the location / connecting
    | "live" // connected and sending
    | "reconnecting" // the connection dropped; trying again
    | "denied" // location permission refused
    | "unavailable"; // no GPS in this browser

type SharingState = {
    status: Status;
    // The job it's sharing for
    job: Job | null;
    // The latest position from the phone, for the helper's own map
    location: Live | null;
    pause: () => void;
    resume: () => void;
    // Look at the jobs again now, e.g. right after a step is marked
    refresh: () => void;
};

const SharingContext = createContext<SharingState | null>(null);

// Sharing starts this long before the helper is due to leave base
const LEAD_MS = 60 * 60 * 1000;
// How often the jobs are checked for one starting or ending
const JOBS_POLL_MS = 60 * 1000;
// Reconnect waits: 2 s, 4 s, 8 s… up to 30 s
const RETRY_FIRST_MS = 2000;
const RETRY_MAX_MS = 30_000;

// The job to share for: one under way, else a confirmed one they leave base for soon
function activeJob(jobs: Job[], now: number): Job | null {
    const running = jobs.find((j) => j.jobStatus === "in_progress" || j.jobStatus === "running_over");
    if (running) return running;
    return (
        jobs.find(
            (j) =>
                j.approvalStatus === "confirmed" &&
                j.jobStatus === "scheduled" &&
                Date.parse(j.jobStartsAt) - now <= LEAD_MS &&
                Date.parse(j.expectedEndAt ?? j.endsAt) > now,
        ) ?? null
    );
}

export function HelperLocationProvider({ children }: { children: React.ReactNode }) {
    const [job, setJob] = useState<Job | null>(null);
    const [pausedFor, setPausedFor] = useState<string | null>(null);
    const [status, setStatus] = useState<Status>("off");
    const [location, setLocation] = useState<Live | null>(null);
    const [check, setCheck] = useState(0);

    // Which job needs sharing, checked every minute and when asked
    useEffect(() => {
        const controller = new AbortController();
        const load = () =>
            staffApi<{ jobs: Job[] }>("/helper/jobs", { signal: controller.signal }).then((res) => {
                if (controller.signal.aborted || !res.data) return;
                const next = activeJob(res.data.jobs, Date.now());
                // Keep the same object while nothing changed, so sharing isn't restarted
                setJob((current) => (current && next && current.bookingId === next.bookingId && current.jobStage === next.jobStage && current.jobStatus === next.jobStatus ? current : next));
            });
        void load();
        const timer = setInterval(load, JOBS_POLL_MS);
        return () => {
            controller.abort();
            clearInterval(timer);
        };
    }, [check]);

    const jobId = job?.bookingId ?? null;
    const sharing = jobId !== null && pausedFor !== jobId;

    // The sharing itself: GPS and the connection, together, only while it should run
    useEffect(() => {
        if (!sharing) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects why nothing is sent
            setStatus(jobId ? "paused" : "off");
            return;
        }
        if (!("geolocation" in navigator)) {
            setStatus("unavailable");
            return;
        }

        let stopped = false;
        let ws: WebSocket | null = null;
        let retry: ReturnType<typeof setTimeout> | null = null;
        let wait = RETRY_FIRST_MS;
        let last: Live | null = null;
        let denied = false;

        const send = (live: Live) => {
            if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "location", ...live }));
        };

        const connect = async () => {
            if (stopped) return;
            if (retry) clearTimeout(retry);
            retry = null;
            try {
                // A fresh token each time: they only last a few minutes, and are only checked on connecting
                const res = await fetch("/api/rt-token");
                if (!res.ok) throw new Error("not signed in");
                const { token }: { token: string } = await res.json();
                if (stopped) return;
                const socket = new WebSocket(`${process.env.NEXT_PUBLIC_REALTIME_URL}?token=${encodeURIComponent(token)}`);
                ws = socket;
                socket.onopen = () => {
                    wait = RETRY_FIRST_MS;
                    if (!denied) setStatus("live");
                    // Catch the map up with where they are now
                    if (last) send({ ...last, timestamp: Date.now() });
                };
                socket.onclose = () => {
                    if (ws === socket) ws = null;
                    scheduleRetry();
                };
            } catch {
                scheduleRetry();
            }
        };

        const scheduleRetry = () => {
            if (stopped || retry) return;
            if (!denied) setStatus("reconnecting");
            retry = setTimeout(connect, wait);
            wait = Math.min(wait * 2, RETRY_MAX_MS);
        };

        setStatus("starting");
        const watch = navigator.geolocation.watchPosition(
            (pos) => {
                denied = false;
                last = { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: Date.now() };
                setLocation(last);
                send(last);
                if (ws?.readyState === WebSocket.OPEN) setStatus("live");
            },
            (err) => {
                if (err.code === err.PERMISSION_DENIED) {
                    denied = true;
                    setStatus("denied");
                }
                // A timeout or no fix yet: the watch keeps trying
            },
            { enableHighAccuracy: true, maximumAge: 10_000 },
        );
        void connect();

        // Back on the tab: reconnect now rather than waiting out the retry
        const onVisible = () => {
            if (document.visibilityState !== "visible" || stopped) return;
            if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
                wait = RETRY_FIRST_MS;
                void connect();
            } else if (last) {
                send({ ...last, timestamp: Date.now() });
            }
        };
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", onVisible);

        return () => {
            stopped = true;
            navigator.geolocation.clearWatch(watch);
            if (retry) clearTimeout(retry);
            ws?.close();
            ws = null;
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("online", onVisible);
            setLocation(null);
        };
    }, [sharing, jobId]);

    const pause = useCallback(() => setPausedFor(jobId), [jobId]);
    const resume = useCallback(() => setPausedFor(null), []);
    const refresh = useCallback(() => setCheck((c) => c + 1), []);

    return (
        <SharingContext.Provider value={{ status, job, location, pause, resume, refresh }}>
            {children}
        </SharingContext.Provider>
    );
}

export function useLocationSharing(): SharingState {
    const value = useContext(SharingContext);
    if (!value) throw new Error("useLocationSharing needs HelperLocationProvider");
    return value;
}

const BANNER: Record<Exclude<Status, "off">, string> = {
    starting: "Starting to share your location…",
    live: "Sharing your live location with the customer",
    reconnecting: "Connection lost. Reconnecting to share your location…",
    paused: "Location sharing is paused",
    denied: "Location is blocked. Allow location for this site in your browser settings so the customer can see you.",
    unavailable: "This browser can't share your location. Please use a phone with location turned on.",
};

// A strip under the top bar while a job needs the helper's location: what's happening, and pause / resume
export function LocationBanner() {
    const { status, job, pause, resume } = useLocationSharing();
    if (status === "off" || !job) return null;

    const tone = status === "live" || status === "starting" ? styles.shareLive : status === "paused" ? styles.sharePaused : styles.shareProblem;
    return (
        <div className={`${styles.shareBanner} ${tone}`} role="status">
            <span className={styles.shareDot} aria-hidden="true"/>
            <span className={styles.shareText}>{BANNER[status]}</span>
            {status === "paused" ? (
                <button type="button" className={styles.shareButton} onClick={resume}>Resume</button>
            ) : status !== "denied" && status !== "unavailable" ? (
                <button type="button" className={styles.shareButton} onClick={pause}>Pause</button>
            ) : null}
        </div>
    );
}
