"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "../../lib/google-maps";
import { KERALA_BOUNDS } from "../ride-form/kerala";
import styles from "./booking-details.module.css";

// Advanced markers need a map ID. NEXT_PUBLIC_GOOGLE_MAP_ID is one styled in Google
// Cloud with tracking-map-style.json (next to this file); without it, Google's test ID
// with a CSS tint that comes close (.mapTinted in booking-details.module.css).
const CUSTOM_MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || null;
const MAP_ID = CUSTOM_MAP_ID ?? "DEMO_MAP_ID";
// The map's colours: royal blue routes, navy markers with yellow accents
const BLUE = "#2f45d8";
const NAVY = "#1c2040";
const YELLOW = "#cf902a";

// The live route is worked out again once the helper has moved this far, or this long
// has passed, whichever comes first. Each one is a paid Routes API call, so not on
// every location update (those come every few seconds).
const REROUTE_METRES = 250;
const REROUTE_MS = 90 * 1000;

type LatLng = { lat: number; lng: number };

// Where the helper is heading now, from their current step (see liveTarget in booking-view)
export type Heading = { to: "pickup" | "destination"; label: string } | null;

type Props = {
    // Bookings keep the addresses, not coordinates, so they're looked up here
    pickup: string | null;
    destination: string;
    // The helper's live location, or null until one arrives
    helper: LatLng | null;
    // The helper's current step in words ("Driver is on the way"), shown on their marker
    helperStatus: string | null;
    // Where the live route goes from the helper, or null for no live route
    heading: Heading;
    // The bar along the bottom: e.g. "Your helper is on the way" / "Location updated 1 min ago"
    status: string;
    detail: string;
    // The booking is happening now: the map gets a blue edge and shows live traffic
    live: boolean;
    // The helper's "Start navigation" button: Google Maps directions to their current leg,
    // every leg of the drive in order (for the route strip), and a call when one is opened
    navigate?: {
        url: string;
        label: string;
        legs: { label: string; url: string; state: "done" | "current" | "todo" }[];
        onOpen: (label: string) => void;
    } | null;
};

type MapParts = {
    map: google.maps.Map;
    helperMarker: google.maps.marker.AdvancedMarkerElement;
    helperLabel: HTMLSpanElement;
    traffic: google.maps.TrafficLayer;
    Route: typeof google.maps.routes.Route;
};

type Eta = { minutes: number; km: number; arrives: Date; label: string };

function marker(html: string, css: string, title: string) {
    const el = document.createElement("div");
    el.style.cssText = css;
    el.innerHTML = html;
    el.title = title;
    return el;
}

// The helper: a navy disc with a yellow arrow in a soft blue halo, and their current
// step in a white chip above it
function helperPin() {
    const el = document.createElement("div");
    el.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:8px;transform:translateY(14px);";
    const label = document.createElement("span");
    label.style.cssText = `display:none;max-width:180px;padding:5px 12px;border-radius:999px;background:#fff;color:${NAVY};font:700 12px/1.3 Inter,system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 10px rgba(28,32,64,0.18);`;
    const dot = document.createElement("span");
    dot.style.cssText = `display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:${NAVY};border:2px solid #fff;box-shadow:0 0 0 12px rgba(47,69,216,0.18),0 2px 6px rgba(0,0,0,0.25);`;
    dot.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="${YELLOW}" style="transform:rotate(45deg)"><path d="M12 2 4 21l8-4 8 4z"/></svg>`;
    el.append(label, dot);
    return { el, label };
}

// Pickup: a navy house on a yellow tile
function homePin() {
    return marker(
        `<svg width="16" height="16" viewBox="0 0 24 24" fill="${NAVY}"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z"/></svg>`,
        `display:grid;place-items:center;width:28px;height:28px;border-radius:7px;background:${YELLOW};border:2px solid ${NAVY};box-shadow:0 2px 6px rgba(0,0,0,0.25);`,
        "Pickup",
    );
}

// Destination: a navy map pin with a yellow centre
function destinationPin() {
    return marker(
        `<svg width="28" height="36" viewBox="0 0 28 36"><path d="M14 0C6.3 0 0 6.2 0 13.9 0 24.3 14 36 14 36s14-11.7 14-22.1C28 6.2 21.7 0 14 0z" fill="${NAVY}"/><circle cx="14" cy="13.5" r="5" fill="${YELLOW}"/></svg>`,
        "display:grid;place-items:center;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.3));",
        "Destination",
    );
}

// Straight-line distance in metres, enough to tell whether the helper has moved
function metresBetween(a: LatLng, b: LatLng) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function formatArrival(date: Date) {
    return date.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).toUpperCase();
}

// The trip (pickup to destination, dashed), and while the helper shares their location:
// where they are, their current step, and a live, traffic-aware route from them to where
// they're heading, with the time and distance left, like Google Maps
export default function TrackingMap({ pickup, destination, helper, helperStatus, heading, status, detail, live, navigate }: Props) {
    const mapRef = useRef<HTMLDivElement>(null);
    const partsRef = useRef<MapParts | null>(null);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // The two addresses, looked up once
    const [ends, setEnds] = useState<{ from: LatLng | null; to: LatLng | null } | null>(null);
    const [eta, setEta] = useState<Eta | null>(null);
    // Whether the helper has been framed yet: the first fix zooms to them, later ones just move the dot
    const framedRef = useRef(false);
    // The live route on the map, and where and when it was worked out
    const liveRouteRef = useRef<{ lines: google.maps.Polyline[]; from: LatLng; at: number; key: string } | null>(null);
    // The leg a route request is out for (one at a time), and the leg wanted now
    const pendingRef = useRef<string | null>(null);
    const wantedRef = useRef<string | null>(null);
    const headingTo = heading?.to ?? null;
    const headingLabel = heading?.label ?? "";

    useEffect(() => {
        let cancelled = false;

        async function init() {
            await loadGoogleMaps();
            const [{ Map, TrafficLayer }, { AdvancedMarkerElement }, { Geocoder }, { Route }] = await Promise.all([
                google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>,
                google.maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>,
                google.maps.importLibrary("geocoding") as Promise<google.maps.GeocodingLibrary>,
                google.maps.importLibrary("routes") as Promise<google.maps.RoutesLibrary>,
            ]);
            if (cancelled || !mapRef.current) return;

            const map = new Map(mapRef.current, {
                center: { lat: 9.38, lng: 76.57 },
                zoom: 9,
                mapId: MAP_ID,
                disableDefaultUI: true,
                zoomControl: true,
            });
            map.fitBounds(KERALA_BOUNDS, 0);
            const pin = helperPin();
            const helperMarker = new AdvancedMarkerElement({ title: "Helper", content: pin.el, zIndex: 10 });
            partsRef.current = { map, helperMarker, helperLabel: pin.label, traffic: new TrafficLayer(), Route };
            setReady(true);

            // Markers for both ends and the planned trip between them
            const geocoder = new Geocoder();
            const locate = async (address: string | null) => {
                if (!address) return null;
                try {
                    const { results } = await geocoder.geocode({ address, region: "in" });
                    const loc = results[0]?.geometry.location;
                    return loc ? { lat: loc.lat(), lng: loc.lng() } : null;
                } catch {
                    return null;
                }
            };
            const [from, to] = await Promise.all([locate(pickup), locate(destination)]);
            if (cancelled) return;
            setEnds({ from, to });
            const bounds = new google.maps.LatLngBounds();
            if (from) {
                new AdvancedMarkerElement({ map, position: from, title: "Pickup", content: homePin() });
                bounds.extend(from);
            }
            if (to) {
                new AdvancedMarkerElement({ map, position: to, title: "Destination", content: destinationPin() });
                bounds.extend(to);
            }
            // Room at the bottom for the status bar
            if (!bounds.isEmpty() && !framedRef.current) map.fitBounds(bounds, { top: 40, bottom: 100, left: 40, right: 40 });
            if (from && to) {
                try {
                    const { routes } = await Route.computeRoutes({ origin: from, destination: to, travelMode: "DRIVING", fields: ["path"] });
                    if (cancelled) return;
                    // A dashed blue line: the stroke is hidden and short dashes repeat along it
                    routes?.[0]
                        ?.createPolylines({
                            polylineOptions: {
                                strokeOpacity: 0,
                                zIndex: 1,
                                icons: [{ icon: { path: "M 0,-1 0,1", strokeColor: BLUE, strokeOpacity: 0.5, strokeWeight: 3, scale: 3 }, offset: "0", repeat: "14px" }],
                            },
                        })
                        .forEach((line) => line.setMap(map));
                } catch {
                    // The markers still show where the trip goes
                }
            }
        }

        init().catch((err: Error) => setError(err.message));
        return () => {
            cancelled = true;
        };
    }, [pickup, destination]);

    // Move the helper's dot with each live update
    useEffect(() => {
        const parts = partsRef.current;
        if (!ready || !parts) return;
        parts.helperMarker.position = helper;
        parts.helperMarker.map = helper ? parts.map : null;
        if (helper && !framedRef.current) {
            framedRef.current = true;
            parts.map.moveCamera({ center: helper, zoom: 14 });
        }
    }, [ready, helper]);

    // The helper's current step on their marker
    useEffect(() => {
        const parts = partsRef.current;
        if (!ready || !parts) return;
        parts.helperLabel.textContent = helperStatus ?? "";
        parts.helperLabel.style.display = helperStatus ? "block" : "none";
    }, [ready, helperStatus]);

    // Live traffic while the booking is happening, as Google Maps colours it
    useEffect(() => {
        const parts = partsRef.current;
        if (!ready || !parts) return;
        parts.traffic.setMap(live ? parts.map : null);
    }, [ready, live]);

    // The live route: from the helper to where their current step says they're heading.
    // Location updates arrive every few seconds; a request already out isn't repeated,
    // and its answer is dropped if the helper has moved on to another leg meanwhile.
    useEffect(() => {
        const parts = partsRef.current;
        const target = headingTo && ends ? (headingTo === "pickup" ? ends.from : ends.to) : null;
        const key = target ? `${headingTo}:${target.lat},${target.lng}` : null;
        wantedRef.current = key;
        if (!ready || !parts || !helper || !key || !target) {
            if (liveRouteRef.current) {
                liveRouteRef.current.lines.forEach((line) => line.setMap(null));
                liveRouteRef.current = null;
                setEta(null);
            }
            return;
        }

        // Same leg, not moved far, not long ago: the route on the map still holds
        const last = liveRouteRef.current;
        if (last && last.key === key && metresBetween(last.from, helper) < REROUTE_METRES && Date.now() - last.at < REROUTE_MS) return;
        if (pendingRef.current === key) return;

        pendingRef.current = key;
        const from = { ...helper };
        parts.Route.computeRoutes({
            origin: from,
            destination: target,
            travelMode: "DRIVING",
            routingPreference: "TRAFFIC_AWARE",
            fields: ["path", "durationMillis", "distanceMeters"],
        })
            .then(({ routes }) => {
                const route = routes?.[0];
                if (wantedRef.current !== key || !route) return;
                const firstRoute = !liveRouteRef.current || liveRouteRef.current.key !== key;
                liveRouteRef.current?.lines.forEach((line) => line.setMap(null));
                // A solid line with a white edge, over the traffic, like a Google Maps route
                const lines = [
                    ...route.createPolylines({ polylineOptions: { strokeColor: "#fff", strokeOpacity: 0.9, strokeWeight: 10, zIndex: 2 } }),
                    ...route.createPolylines({ polylineOptions: { strokeColor: BLUE, strokeOpacity: 1, strokeWeight: 6, zIndex: 3 } }),
                ];
                lines.forEach((line) => line.setMap(parts.map));
                liveRouteRef.current = { lines, from, at: Date.now(), key };

                const ms = route.durationMillis ?? 0;
                setEta({
                    minutes: Math.max(1, Math.round(ms / 60_000)),
                    km: (route.distanceMeters ?? 0) / 1000,
                    arrives: new Date(Date.now() + ms),
                    label: headingLabel,
                });
                // A new leg: show all of it once
                if (firstRoute) {
                    const bounds = new google.maps.LatLngBounds();
                    bounds.extend(from);
                    bounds.extend(target);
                    parts.map.fitBounds(bounds, { top: 70, bottom: 100, left: 40, right: 40 });
                }
            })
            .catch(() => {
                // No live route this time; the next location update tries again
            })
            .finally(() => {
                if (pendingRef.current === key) pendingRef.current = null;
            });
    }, [ready, ends, helper, headingTo, headingLabel]);

    // Nothing more to draw once the map is gone
    useEffect(() => () => {
        wantedRef.current = null;
    }, []);

    const trackLive = () => {
        if (helper) partsRef.current?.map.moveCamera({ center: helper, zoom: 15 });
    };

    return (
        <div className={[styles.mapCard, live && styles.mapLive, !CUSTOM_MAP_ID && styles.mapTinted].filter(Boolean).join(" ")}>
            {error ? (
                <p role="alert" className={styles.mapError}>Map unavailable: {error}</p>
            ) : (
                <div ref={mapRef} className={styles.mapCanvas}/>
            )}
            {eta && (
                <div className={styles.mapEta} role="status">
                    <strong>{eta.minutes < 60 ? `${eta.minutes} min` : `${Math.floor(eta.minutes / 60)} h ${eta.minutes % 60} min`}</strong>
                    <span>{eta.km < 10 ? eta.km.toFixed(1) : Math.round(eta.km)} km {eta.label}</span>
                    <span>Arrives around {formatArrival(eta.arrives)}</span>
                </div>
            )}
            <div className={styles.mapBar} role="status">
                <div>
                    <strong>
                        {live && <span className={styles.mapLiveDot} aria-hidden="true"/>}
                        {status}
                    </strong>
                    <span>{detail}</span>
                </div>
                <div className={styles.mapActions}>
                    {helper && (
                        <button type="button" className={navigate ? styles.btnOutline : styles.btnRed} onClick={trackLive}>
                            {navigate ? "Show me" : "Track live"}
                        </button>
                    )}
                    {navigate && (
                        // A new tab on a computer; on a phone the Google Maps app takes over
                        <a
                            href={navigate.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${styles.btnRed} ${styles.navButton}`}
                            aria-label={`Start navigation to ${navigate.label} in Google Maps`}
                            onClick={() => navigate.onOpen(navigate.label)}
                        >
                            <NavigateIcon/>
                            <span className={styles.navText}>
                                Start navigation
                                <small>to {navigate.label}</small>
                            </span>
                        </a>
                    )}
                </div>
            </div>
            {navigate && navigate.legs.length > 1 && (
                // Every leg of the drive: done ones ticked, the button's one highlighted.
                // Any leg can be opened from here, e.g. to go back to one.
                <ol className={styles.routeLegs} aria-label="Your route">
                    {navigate.legs.map((leg, i) => (
                        <li key={leg.label} className={styles[`leg_${leg.state}`]}>
                            <a
                                href={leg.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => navigate.onOpen(leg.label)}
                                aria-label={`Navigate to ${leg.label} in Google Maps${leg.state === "done" ? " (done)" : ""}`}
                                aria-current={leg.state === "current" ? "step" : undefined}
                            >
                                <span className={styles.legNum} aria-hidden="true">{leg.state === "done" ? "✓" : i + 1}</span>
                                {leg.label}
                            </a>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

// A navigation arrow, like Google Maps' "Start" button
function NavigateIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M21.7 2.3a1 1 0 0 0-1.06-.23l-18 7a1 1 0 0 0 .08 1.9l7.5 2.3 2.3 7.5a1 1 0 0 0 1.9.08l7-18a1 1 0 0 0-.22-1.05z"/>
        </svg>
    );
}
