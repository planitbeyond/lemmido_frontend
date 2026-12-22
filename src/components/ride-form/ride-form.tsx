"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image, { getImageProps } from "next/image";
import { preload } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import { COUNTRIES, formatMoney, type Country } from "../../lib/currency";
import { useCountry } from "../../lib/use-country";
import { MIN_NOTICE_HOURS, parseDateInputValue, toDateInputValue } from "../../lib/booking-dates";
import BookingDatePicker from "../booking-date-picker";
import BookingTimeSelect from "../booking-time-select";
import CountrySelect from "../country-select";
import PayButton from "../pay-button";
import type { PickedLocation } from "./kerala";
import PlaceSearch from "./place-search";
import RideMap from "./ride-map";
import { QuoteSubmitted, accountDetails, COUNTRY_CODES, EMPTY_DETAILS, AirportDirectionIcon, PlaceIcon, ServiceIcon, StepHeading, Stepper, WHO_FOR, type Details, type WhoFor } from "./booking-shared";
import { useTrip, type Quote, type Trip, type VehicleSource } from "./use-trip";
import ServiceAside from "./service-aside";
import styles from "./booking-wizard.module.css";

type Ride = {
    from: PickedLocation;
    to: PickedLocation;
    date: string;
    time: string;
    // Companion: how long the helper stays (booking `service_hrs`)
    serviceHours?: number;
    // Driver: how long the driver waits at the destination
    waitingHours?: number;
    vehicleSource: VehicleSource;
    roundTrip: boolean;
    days: number;
    // Multi-day: the last day, YYYY-MM-DD
    endDate?: string;
    booking: SavedBooking;
};

// What POST /bookings returns. Amounts are minor units (paise for INR).
type SavedBooking = {
    bookingId: string;
    approvalMode: Quote["approvalMode"];
    quoteAmount: number | null;
    currency: string;
};

type Field = "from" | "to";

// A hospital visit is a companion booking whose destination is always a hospital.
// An airport transfer is a driver booking with one end at an airport.
type Kind = "driver" | "companion" | "hospital_visit" | "airport_transfer";

// The kinds booked as the backend's driver service
function isDriverKind(kind: Kind) {
    return kind === "driver" || kind === "airport_transfer";
}

// The airports we serve (Kochi and Trivandrum), the fixed end of an airport transfer
type AirportDirection = "to" | "from";
const AIRPORTS: (PickedLocation & { code: string; name: string })[] = [
    { code: "COK", name: "Kochi", address: "Cochin International Airport (COK), Nedumbassery", lat: 10.152, lng: 76.4019 },
    { code: "TRV", name: "Trivandrum", address: "Trivandrum International Airport (TRV), Thiruvananthapuram", lat: 8.4821, lng: 76.9201 },
];
type FlightType = "international" | "domestic";
const FLIGHT_TYPES: [FlightType, string][] = [["international", "International"], ["domestic", "Domestic"]];
// What a Lemmido car takes. The bag figure is a rule of thumb for a sedan's boot:
// above either, the customer is told when they pick the car.
const LEMMIDO_SEATS = 4;
const LEMMIDO_BAGS = 3;
const MAX_PASSENGERS = 8;
const MAX_BAGS = 10;
const countOptions = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

// Icons for the airport transfer's trip fields, from Google's Material Symbols
// (rounded, weight 400; Apache 2.0)
const TRIP_ICONS = {
    person: "M480-481q-66 0-108-42t-42-108q0-66 42-108t108-42q66 0 108 42t42 108q0 66-42 108t-108 42ZM160-220v-34q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5t127.92 44.69q31.3 14.13 50.19 40.97Q800-292 800-254v34q0 24.75-17.62 42.37Q764.75-160 740-160H220q-24.75 0-42.37-17.63Q160-195.25 160-220Zm60 0h520v-34q0-16-9.5-30.5T707-306q-64-31-117-42.5T480-360q-57 0-111 11.5T252-306q-14 7-23 21.5t-9 30.5v34Zm260-321q39 0 64.5-25.5T570-631q0-39-25.5-64.5T480-721q-39 0-64.5 25.5T390-631q0 39 25.5 64.5T480-541Zm0-90Zm0 411Z",
    luggage: "M260-120q-24.75 0-42.37-17.63Q200-155.25 200-180v-480q0-24.75 17.63-42.38Q235.25-720 260-720h105v-100q0-24.75 17.63-42.38Q400.25-880 425-880h110q24.75 0 42.38 17.62Q595-844.75 595-820v100h105q24.75 0 42.38 17.62Q760-684.75 760-660v480q0 24.75-17.62 42.37Q724.75-120 700-120q0 17-11.5 28.5T660-80q-17 0-28.5-11.5T620-120H340q0 17-11.5 28.5T300-80q-17 0-28.5-11.5T260-120Zm0-60h440v-480H260v480Zm134.82-420q-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v300q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63 8.5-8.62 8.5-21.37v-300q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62Zm170 0q-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v300q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63 8.5-8.62 8.5-21.37v-300q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62ZM425-720h110v-100H425v100Zm55 300Z",
};

function TripIcon({ name }: { name: keyof typeof TRIP_ICONS }) {
    return (
        <svg viewBox="0 -960 960 960" fill="currentColor" className={styles.flightIcon} aria-hidden="true">
            <path d={TRIP_ICONS[name]}/>
        </svg>
    );
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const airportByCode = (code: string | undefined) => AIRPORTS.find((a) => a.code === code) ?? AIRPORTS[0];

type Props = {
    kind: Kind;
};

const RED = "#872e7c";

// The steps before Review, in the order each kind asks them. An airport transfer
// starts from the flight: the trip first, then when, then who's travelling.
type StepId = "details" | "location" | "time" | "vehicle";
const STEP_ORDER: Record<"standard" | "airport", StepId[]> = {
    standard: ["details", "location", "time", "vehicle"],
    // The pickup date and time are picked with the car (the free times depend on it)
    airport: ["location", "vehicle", "details"],
};
const STEP_NAMES: Record<"standard" | "airport", string[]> = {
    standard: ["Details", "Location", "Date & Time", "Vehicle", "Review", "Payment"],
    airport: ["Your Flight", "Car & Time", "Details", "Review", "Payment"],
};

// The hours field each kind of ride asks for. A companion is booked for at least
// an hour; a driver may not wait at all.
const HOURS_FIELD: Record<Kind, { label: string; min: number; hint: string }> = {
    companion: { label: "Service hours", min: 1, hint: "How long the companion stays with you, up to 9 hours." },
    hospital_visit: { label: "Service hours", min: 1, hint: "How long the companion stays with you, up to 9 hours." },
    driver: { label: "Waiting time at the destination", min: 0, hint: "How long the driver waits before the return trip." },
    airport_transfer: { label: "Waiting time at the destination", min: 0, hint: "How long the driver waits before the return trip." },
};

// The backend's service for each kind of ride (services.service_id, from the seed)
// A hospital visit is booked as a companion with the purpose fixed to "hospital"
// The service's name, shown above every step's heading
const SERVICE_NAME: Record<Kind, string> = { driver: "Driver", companion: "Companion", hospital_visit: "Hospital visit", airport_transfer: "Airport transfer" };

const SERVICE_ID: Record<Kind, string> = { driver: "ser_01", companion: "ser_03", hospital_visit: "ser_03", airport_transfer: "ser_01" };

// R1: a task lasts at most 9 h. Longer jobs need an admin's approval: the customer
// still picks a day and time, and the admin assigns a helper.
const MAX_TASK_MINUTES = 9 * 60;

// The longest multi-day job that can be booked (the backend's MAX_TRIP_DAYS)
const MAX_TRIP_DAYS = 30;

const COMPANION_PURPOSES = [
    { value: "hospital", label: "Hospital" },
    { value: "bank", label: "Bank" },
    { value: "office", label: "Office" },
    { value: "other", label: "Other" },
];

const EXTRAS = [
    { value: "childSeat", label: "Child Seat" },
    { value: "wheelchair", label: "Wheelchair Support" },
];

// 1 h steps up to the 9 h a task may last
function hourOptions(min: number) {
    return Array.from({ length: 10 }, (_, i) => i).filter((h) => h >= min);
}

// YYYY-MM-DD, `days` - 1 days after `date`: the last day of a job that starts on `date`
function lastDayOf(date: string, days: number) {
    const day = parseDateInputValue(date);
    day.setDate(day.getDate() + days - 1);
    return toDateInputValue(day);
}

function formatDay(date: string) {
    return parseDateInputValue(date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// 14:30 as 02:30 PM
function to12Hour(time: string) {
    const [h, m] = time.split(":").map(Number);
    return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function formatHours(hours: number) {
    return `${hours} h`;
}

// Saves the booking for the signed-in customer. The backend works out the trip and
// price again, and checks the day isn't full and a helper is still free.
// Why the picked pickup time can't be booked any more, or null when it can. Checked
// when leaving the Date & Time and Vehicle steps, so the customer hears about it then
// rather than after filling everything in. The notice period always applies, and a
// helper has to be free for the whole job (over `days` days), whether it's
// auto-approved or goes to an admin, who assigns the helper later.
async function timeProblem(
    date: string,
    time: string,
    taskMinutes: number | undefined,
    leadMinutes: number | undefined,
    days: number,
): Promise<string | null> {
    if (Date.parse(`${date}T${time}:00+05:30`) - Date.now() < MIN_NOTICE_HOURS * 60 * 60 * 1000) {
        return `That time is now less than ${MIN_NOTICE_HOURS} hours away. Please pick a later one.`;
    }
    if (!taskMinutes) return null;
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/check-availability`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date, time, taskMinutes, leadMinutes, days }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.error ?? `Couldn't check that time (HTTP ${res.status}). Please try again.`;
    return data.available ? null : "No helper is free at that time any more. Please pick another one.";
}

const SIGN_IN_ERROR = "Please sign in to book.";

// What was filled in, kept while the customer signs in or signs up from the review
// step, so they come back to it as they left it. Per tab (sessionStorage), per service.
type Draft = {
    savedAt: number;
    whoFor: WhoFor;
    details: Details;
    from: PickedLocation | null;
    to: PickedLocation | null;
    landmarks: Record<Field, boolean>;
    hoursInput: string;
    vehicleSource: VehicleSource;
    roundTripPicked: boolean;
    days: number;
    date: string | undefined;
    // Airport transfer: which way, and which airport
    airportDirection?: AirportDirection;
    airportCode?: string;
    // Every form field by name, for the ones the browser keeps (gender, extras, time…)
    fields: Record<string, string>;
};

// Where the sign-in page sends the customer back to: ?resume restores the draft
const RESUME_PARAM = "resume";
// An older draft is dropped: its day and time have likely gone
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const draftKey = (kind: Kind) => `lemmido:booking-draft:${kind}`;

// The saved draft as stored, only when the page was opened to resume it. A string, so
// useSyncExternalStore sees the same value on every read.
function storedDraft(kind: Kind): string | null {
    try {
        return new URLSearchParams(window.location.search).has(RESUME_PARAM) ? sessionStorage.getItem(draftKey(kind)) : null;
    } catch {
        return null;
    }
}

function parseDraft(stored: string | null): Draft | null {
    try {
        const draft = JSON.parse(stored ?? "null") as Draft | null;
        return draft && Date.now() - draft.savedAt < DRAFT_MAX_AGE_MS ? draft : null;
    } catch {
        return null;
    }
}

// Nothing to listen to: the draft is read once, when the page opens
const noSubscription = () => () => {};

function writeDraft(kind: Kind, draft: Omit<Draft, "savedAt">) {
    try {
        sessionStorage.setItem(draftKey(kind), JSON.stringify({ ...draft, savedAt: Date.now() }));
    } catch {
        // Storage blocked (e.g. private mode): they'll sign in and fill it in again
    }
}

function clearDraft(kind: Kind) {
    try {
        sessionStorage.removeItem(draftKey(kind));
    } catch {
        // Nothing to clear
    }
}

async function saveBooking(booking: Record<string, unknown>): Promise<SavedBooking> {
    // A short-lived token that tells the backend who is booking
    const tokenRes = await fetch("/api/rt-token");
    if (tokenRes.status === 401) throw new Error(SIGN_IN_ERROR);
    if (!tokenRes.ok) throw new Error(`Couldn't check you're signed in (HTTP ${tokenRes.status}).`);
    const { token }: { token: string } = await tokenRes.json();

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(booking),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    return data as SavedBooking;
}

// The details, landmarks and extras have no backend fields yet, so they go to the
// admin in the booking's description, ahead of the customer's own notes
function describe(data: FormData) {
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const whoFor = WHO_FOR.find((w) => w.value === data.get("whoFor"))?.label ?? "";
    const extras = EXTRAS.filter((e) => data.get(e.value)).map((e) => e.label);
    const airport = text("airport") && airportByCode(text("airport"));
    return [
        airport && `Airport transfer: ${text("airportDirection") === "from" ? "from" : "to"} ${airport.address}`,
        text("flightType") && `Flight type: ${text("flightType") === "domestic" ? "Domestic" : "International"}`,
        text("flightNumber") && `Flight: ${text("flightNumber")}`,
        text("passengers") && `Passengers: ${text("passengers")}`,
        text("bags") && `Bags: ${text("bags")}`,
        `Booking for: ${whoFor}`,
        `Name: ${text("name")} (${text("gender")})`,
        `Phone: ${text("phoneCode")} ${text("phone")}`,
        text("fromLandmark") && `Pickup landmark: ${text("fromLandmark")}`,
        text("toLandmark") && `Drop landmark: ${text("toLandmark")}`,
        extras.length > 0 && `Extras: ${extras.join(", ")}`,
        text("description"),
    ].filter(Boolean).join("\n");
}

// The Vehicle step's car images only mount when that step opens, so they would pop in late.
// Preloading them with the same props as the <Image> below lets the browser reuse the request.
const VEHICLE_IMAGES = [
    { src: "/booking/car-own.png", width: 174, height: 112 },
    { src: "/booking/car-lemmido.png", width: 170, height: 119 },
] as const;

function preloadVehicleImages() {
    for (const image of VEHICLE_IMAGES) {
        const { props } = getImageProps({ ...image, alt: "" });
        preload(props.src, { as: "image", imageSrcSet: props.srcSet, fetchPriority: "low" });
    }
}

// Back from signing in (?resume) with a draft: the form starts again from it, on the review step
export default function RideForm({ kind }: Props) {
    // None on the server, so the page renders fresh there and switches to the draft in the browser
    const stored = useSyncExternalStore(noSubscription, () => storedDraft(kind), () => null);
    const draft = useMemo(() => parseDraft(stored), [stored]);
    return <RideFormSteps key={draft ? "restored" : "new"} kind={kind} draft={draft}/>;
}

function RideFormSteps({ kind, draft }: Props & { draft: Draft | null }) {
    const isAirport = kind === "airport_transfer";
    const flow = isAirport ? "airport" : "standard";
    const steps = STEP_NAMES[flow];
    // Where each step sits in this kind's order, then Review and Payment
    const S = Object.fromEntries(STEP_ORDER[flow].map((id, i) => [id, i])) as Record<StepId, number>;
    const REVIEW_STEP = STEP_ORDER[flow].length;
    const DONE_STEP = REVIEW_STEP + 1;
    // The step with the pickup date and time
    const timeStep = isAirport ? S.vehicle : S.time;
    const router = useRouter();
    const pathname = usePathname();
    preloadVehicleImages();
    const formRef = useRef<HTMLFormElement>(null);
    const stepRefs = useRef<(HTMLFieldSetElement | null)[]>([]);
    const [step, setStep] = useState(draft ? REVIEW_STEP : 0);
    const [whoFor, setWhoFor] = useState<WhoFor>(draft?.whoFor ?? "self");
    // The phone is prefilled from the login when booking for yourself; still editable
    const { data: session, isPending: sessionPending } = authClient.useSession();
    const account = accountDetails(session?.user as { name?: string | null; phoneNumber?: string | null } | undefined);
    const [details, setDetails] = useState<Details>(draft?.details ?? EMPTY_DETAILS);
    // The session loads after the first render: fill the details once it arrives
    const [filledFromAccount, setFilledFromAccount] = useState(false);
    if (session && !filledFromAccount) {
        setFilledFromAccount(true);
        if (whoFor === "self" && !details.name && !details.phone) setDetails(account);
    }

    function pickWhoFor(value: WhoFor) {
        setWhoFor(value);
        if (value === "self") {
            setDetails(account);
        } else if (whoFor === "self") {
            // Someone else's booking: don't keep your own details in their fields
            setDetails(EMPTY_DETAILS);
        }
    }
    const [fromPicked, setFrom] = useState<PickedLocation | null>(draft?.from ?? null);
    const [toPicked, setTo] = useState<PickedLocation | null>(draft?.to ?? null);
    // Airport transfer: which way, and the airport, which is that end of the trip
    const [airportDirection, setAirportDirection] = useState<AirportDirection>(draft?.airportDirection ?? "to");
    const [airportCode, setAirportCode] = useState(draft?.airportCode ?? AIRPORTS[0].code);
    const airport = airportByCode(airportCode);
    // Airport transfer: the flight type (which tells the driver the terminal), and who
    // and what is travelling, so the car fits. Kept as form fields, so a draft keeps them.
    const [flightType, setFlightType] = useState<FlightType | undefined>(draft?.fields.flightType as FlightType | undefined);
    const [passengers, setPassengers] = useState(Number(draft?.fields.passengers) || 1);
    const [bags, setBags] = useState(Number(draft?.fields.bags ?? 1));
    const groupFits = passengers <= LEMMIDO_SEATS && bags <= LEMMIDO_BAGS;

    // The airport's end of the trip; the customer picks the other one
    const airportField: Field | null = isAirport ? airportDirection : null;
    const from = airportField === "from" ? airport : fromPicked;
    const to = airportField === "to" ? airport : toPicked;
    // The field a map click fills: for an airport transfer, always the customer's end
    const [activeFieldPicked, setActiveField] = useState<Field>("from");
    const activeField: Field = airportField ? (airportField === "to" ? "from" : "to") : activeFieldPicked;
    const [landmarks, setLandmarks] = useState<Record<Field, boolean>>(draft?.landmarks ?? { from: false, to: false });
    const [error, setError] = useState<string | null>(null);
    const [submitted, setSubmitted] = useState<Ride | null>(null);
    // Where the customer pays from, which sets the currency
    const [country] = useCountry();
    const [saving, setSaving] = useState(false);
    // On the payment step, with no payment under way: the booking can still be changed
    const [canLeavePayment, setCanLeavePayment] = useState(false);
    // Checking the picked time is still free before moving on
    const [checking, setChecking] = useState(false);
    // What the review step lists, read from the form when it opens
    const [review, setReview] = useState<Record<string, string>>(draft?.fields ?? {});
    const [date, setDate] = useState<string | undefined>(draft?.date);
    // Service hours for a companion, waiting time for a driver
    const [hoursInput, setHoursInput] = useState(draft?.hoursInput ?? (isDriverKind(kind) ? "0" : ""));
    const [vehicleSource, setVehicleSource] = useState<VehicleSource>(draft?.vehicleSource ?? "ours");
    // Driver in our vehicle: bring the customer back to the pickup. A driver in the
    // customer's vehicle always does, to take the car home.
    const [roundTripPicked, setRoundTripPicked] = useState(draft?.roundTripPicked ?? false);
    const roundTrip = isDriverKind(kind) && (vehicleSource === "customer" || (!isAirport && roundTripPicked));
    // A one-way driver drops the customer off and leaves, so there's no waiting time
    // An airport transfer never waits: the customer is dropped at the airport or home
    const hasOnSiteTime = !isDriverKind(kind) || (roundTrip && !isAirport);
    // Driver: a job over several days, the same driver throughout (an admin prices it)
    const [days, setDays] = useState(draft?.days ?? 1);
    const isMultiDay = kind === "driver" && days > 1;
    const endDate = isMultiDay && date ? lastDayOf(date, days) : undefined;
    const hoursField = HOURS_FIELD[kind];
    const hours = hoursInput === "" ? NaN : Number(hoursInput);
    const onSiteMinutes = !hasOnSiteTime
        ? 0
        : hours >= hoursField.min && hours <= 9 ? Math.round(hours * 60) : undefined;

    // The trip and its price, once everything it needs is filled in
    const tripState = useTrip(
        from && to && onSiteMinutes !== undefined
            ? {
                  serviceId: SERVICE_ID[kind],
                  vehicleSource,
                  from: { lat: from.lat, lng: from.lng },
                  to: { lat: to.lat, lng: to.lng },
                  onSiteMinutes,
                  roundTrip,
                  days,
              }
            : undefined,
    );
    const trip = tripState.status === "done" ? tripState.trip : null;
    // Over 9 h or more than one day: an admin prices it and assigns the helper. The 9 h
    // is the whole job window, base to base on the 30 min grid (as the backend's quote
    // checks it): leaving base off the half hour can add up to 30 min to the driving and
    // service time
    const needsAdmin = trip !== null && (isMultiDay || trip.jobMinutes > MAX_TASK_MINUTES);
    // What helper availability is checked for, unrounded so it's the same window saving
    // the booking checks: the whole job, from leaving base leadMinutes before the pickup,
    // over jobDays days. Checked the same way whether it's auto-approved or needs an
    // admin, so only days and times a helper can take are offered either way.
    const taskMinutes = trip?.taskMinutes;
    const leadMinutes = trip?.leaveBaseMinutes;
    const jobDays = isMultiDay ? days : 1;

    // Why there are no times to pick yet
    let taskHint: string;
    if (!from || !to) taskHint = "Pick the pickup and drop locations first.";
    else if (onSiteMinutes === undefined) taskHint = `Pick the ${hoursField.label.toLowerCase()} first.`;
    else if (tripState.status === "error") taskHint = "Couldn't work out the route. Please try again.";
    else taskHint = "Working out the route…";

    const who = isDriverKind(kind) ? "driver" : "companion";
    const traveller = whoFor === "self" ? "you'll" : whoFor === "parents" ? "your parent will" : "they'll";

    function handleMapPick(location: PickedLocation) {
        if (activeField === "from") {
            setFrom(location);
            // Move on to To so the next click sets the drop-off
            if (!to) setActiveField("to");
        } else {
            setTo(location);
        }
    }

    // What's missing on a step that the browser can't check itself, or null
    function stepProblem(i: number, data: FormData): string | null {
        if (isAirport && i === S.location && !data.get("flightType")) return "Choose whether the flight is international or domestic.";
        if (i === S.location && (!from || !to)) {
            return isAirport ? `Enter the address ${airportDirection === "to" ? "we pick you up from" : "we drop you at"}.` : "Pick both a pickup and a drop location.";
        }
        if (i === timeStep && !data.get("time")) {
            if (isAirport) return date ? "Enter the pickup time." : "Pick the pickup date on the calendar.";
            if (taskMinutes) return "Pick a pickup time.";
            return date ? taskHint : "Pick a day on the calendar.";
        }
        if (i === S.vehicle && days > MAX_TRIP_DAYS) return `A booking can cover at most ${MAX_TRIP_DAYS} days.`;
        return null;
    }

    // Checks steps `first`..`last`; on a problem, opens that step and points at it
    function check(first: number, last: number) {
        const data = new FormData(formRef.current!);
        for (let i = first; i <= last; i++) {
            const fieldset = stepRefs.current[i];
            const invalid = fieldset && [...fieldset.elements].find(
                (el): el is HTMLInputElement => "checkValidity" in el && !(el as HTMLInputElement).checkValidity(),
            );
            const problem = stepProblem(i, data);
            if (invalid || problem) {
                setStep(i);
                setError(problem);
                // The step has to be visible before the browser can point at the field
                if (invalid) requestAnimationFrame(() => invalid.reportValidity());
                return false;
            }
        }
        setError(null);
        return true;
    }

    async function goNext() {
        // Going to Review re-checks every step: a later one can undo an earlier one
        // (another vehicle changes the trip, and so the free times)
        if (!check(step + 1 === REVIEW_STEP ? 0 : step, step)) return;
        // The picked time, checked again once the vehicle (and so the trip) is known too
        if (step === timeStep || step + 1 === REVIEW_STEP) {
            const time = new FormData(formRef.current!).get("time");
            if (date && typeof time === "string" && time) {
                setChecking(true);
                try {
                    const problem = await timeProblem(date, time, taskMinutes, leadMinutes, jobDays);
                    if (problem) {
                        setStep(timeStep);
                        setError(problem);
                        return;
                    }
                } catch {
                    setError("Couldn't check that time is still free. Please try again.");
                    return;
                } finally {
                    setChecking(false);
                }
            }
        }
        if (step + 1 === REVIEW_STEP) {
            const data = new FormData(formRef.current!);
            setReview(Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])));
        }
        setStep(step + 1);
    }

    function goBack() {
        setError(null);
        setStep(step - 1);
    }

    // Back to an earlier step, from the step tracker
    function goToStep(target: number) {
        setError(null);
        // Nothing is booked until it's paid, so it's submitted again after changing it
        if (step === DONE_STEP) setSubmitted(null);
        setStep(target);
    }

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (step < REVIEW_STEP) {
            goNext();
            return;
        }
        // A quote request is sent once
        if (submitted) return;
        // A later step can undo an earlier one (another vehicle changes the free times)
        if (!check(0, REVIEW_STEP - 1) || !trip || !from || !to || !date) return;
        const data = new FormData(event.currentTarget);
        // Signed out: sign in (or up) first, then back to this review step as it is
        if (!session && !sessionPending) {
            goToSignIn(data);
            return;
        }
        const time = String(data.get("time"));
        setSaving(true);
        setError(null);
        try {
            // The notice period, a full day and a free helper are checked again by the backend
            const booking = await saveBooking({
                serviceId: SERVICE_ID[kind],
                vehicleSource,
                from,
                to,
                onSiteMinutes,
                roundTrip,
                days,
                date,
                ...(endDate ? { endDate } : {}),
                time,
                ...(kind === "companion" ? { companionPurpose: data.get("companionPurpose") } : {}),
                ...(kind === "hospital_visit" ? { companionPurpose: "hospital" } : {}),
                description: describe(data),
                country,
            });
            setSubmitted({
                from,
                to,
                date,
                time,
                serviceHours: !isDriverKind(kind) ? hours : undefined,
                waitingHours: isDriverKind(kind) && hasOnSiteTime ? hours : undefined,
                vehicleSource,
                roundTrip,
                days,
                endDate,
                booking,
            });
            clearDraft(kind);
            // Paid on the site: on to payment. A quote request stays on the review step,
            // whose price panel then says it's submitted.
            if (booking.approvalMode === "auto") setStep(DONE_STEP);
        } catch (saveError) {
            const { message } = saveError as Error;
            // The session ran out while filling it in
            if (message === SIGN_IN_ERROR) {
                goToSignIn(data);
                return;
            }
            setError(message === SIGN_IN_ERROR ? message : `Couldn't save the booking: ${message}`);
        } finally {
            setSaving(false);
        }
    }

    function goToSignIn(data: FormData) {
        writeDraft(kind, {
            whoFor,
            details,
            from: fromPicked,
            to: toPicked,
            landmarks,
            hoursInput,
            vehicleSource,
            roundTripPicked,
            days,
            date,
            airportDirection,
            airportCode,
            fields: Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])),
        });
        router.push(`/login?callbackURL=${encodeURIComponent(`${pathname}?${RESUME_PARAM}=1`)}`);
    }

    const nextLabel = step === REVIEW_STEP - 1 ? "Review" : "Continue";

    // The calendar and the pickup times: on the date step, or with the car for an airport transfer
    const dateTimePicker = (
                    <div className={`${styles.columns} ${styles.columnsDate} ${isAirport ? styles.dateStacked : ""}`}>
                        <div className={`${styles.calendar} ${isAirport ? styles.calendarCompact : ""}`}>
                            <BookingDatePicker
                                name="date"
                                label="Date"
                                hideLabel
                                accentColor={RED}
                                taskMinutes={taskMinutes}
                                leadMinutes={leadMinutes}
                                days={jobDays}
                                onChange={setDate}
                                defaultValue={draft?.date}
                            />
                        </div>
                        <div className={styles.stack} style={{ gap: 24, paddingTop: 4 }}>
                            {/* First, since the free pickup times depend on how long the job takes */}
                            {hasOnSiteTime && (
                                <label className={styles.field} style={{ flex: "none" }}>
                                    <span>{hoursField.label}<span className={styles.req}>*</span></span>
                                    <select
                                        name={isDriverKind(kind) ? "waitingHours" : "serviceHours"}
                                        required
                                        value={hoursInput}
                                        onChange={(event) => setHoursInput(event.target.value)}
                                        className={styles.select}
                                        style={{ maxWidth: 220 }}
                                    >
                                        {hoursInput === "" && <option value="" disabled>Pick the hours</option>}
                                        {hourOptions(hoursField.min).map((h) => (
                                            <option key={h} value={String(h)}>{formatHours(h)}</option>
                                        ))}
                                    </select>
                                    <span className={styles.hint}>{hoursField.hint}</span>
                                </label>
                            )}
                            {isAirport ? (
                                // Typed, not picked: the customer knows their flight. The backend books on
                                // the half hour, and whether a driver is free is checked on Continue.
                                <label className={`${styles.field} ${styles.timeField}`}>
                                    <span>
                                        {airportDirection === "to" ? "Pickup time at your door" : "Pickup time at arrivals"} (India time)
                                        <span className={styles.req}>*</span>
                                    </span>
                                    <input
                                        type="time"
                                        name="time"
                                        required
                                        step={30 * 60}
                                        defaultValue={draft?.fields.time}
                                        className={styles.input}
                                    />
                                    <span className={styles.hint}>On the hour or half hour, e.g. 06:30. We check a driver is free when you continue.</span>
                                </label>
                            ) : (
                            <BookingTimeSelect
                                name="time"
                                label={isMultiDay ? "Pickup Time on the first day" : "Pickup Time"}
                                variant="chips"
                                accentColor={RED}
                                date={date}
                                taskMinutes={taskMinutes}
                                leadMinutes={leadMinutes}
                                days={jobDays}
                                taskHint={taskHint}
                                adminNote={needsAdmin}
                                defaultValue={draft?.fields.time}
                            />
                            )}
                        </div>
                    </div>
    );

    return (
        <div className={styles.page}>
            <div className={styles.layout}>
            <div className={styles.card}>
                <div className={styles.top}>
                    <Image src="/booking/logo.svg" alt="Lemmido" width={86} height={17}/>
                    <Link href="/#services" className={styles.close} aria-label="Close and go back to services">
                        <Image src="/booking/close.svg" alt="" width={24} height={24}/>
                    </Link>
                </div>
                {/* Back to a finished step, until the booking is paid */}
                <Stepper steps={steps} step={step} onStepClick={(step === DONE_STEP ? canLeavePayment : !saving) ? goToStep : undefined}/>

                <form ref={formRef} onSubmit={handleSubmit} noValidate className={styles.body} data-step={step === REVIEW_STEP ? "review" : undefined}>
                    {/* Every step stays mounted (only hidden), so going back keeps what was entered */}
                    <fieldset ref={(el) => { stepRefs.current[S.details] = el; }} hidden={step !== S.details} style={{ border: "none", margin: 0, padding: 0 }}>
                        <StepHeading service={SERVICE_NAME[kind]} icon={kind} total={steps.length} step={S.details} title="Who are you booking for?" lead={`Tell us who needs the ${kind === "airport_transfer" ? "airport transfer" : kind === "driver" ? "transportation" : kind === "hospital_visit" ? "hospital visit" : "companion"} service.`}/>
                        <div className={`${styles.columns} ${styles.columnsWide}`}>
                            <div className={styles.stack}>
                                <div className={styles.whoRow} role="radiogroup" aria-label="Who is it for?">
                                    {WHO_FOR.map((option) => (
                                        <label key={option.value} className={styles.whoCard}>
                                            <input
                                                type="radio"
                                                name="whoFor"
                                                value={option.value}
                                                checked={whoFor === option.value}
                                                onChange={() => pickWhoFor(option.value)}
                                                className={styles.srOnly}
                                            />
                                            <span className={styles.maskIcon} style={{ "--icon": `url(${option.icon})` } as React.CSSProperties}/>
                                            {option.label}
                                        </label>
                                    ))}
                                </div>
                                <h2 className={styles.sectionTitle}>Personal details</h2>
                                <div className={styles.fieldRow}>
                                    <label className={styles.field}>
                                        <span>Name<span className={styles.req}>*</span></span>
                                        <input
                                            name="name"
                                            required
                                            autoComplete={whoFor === "self" ? "name" : "off"}
                                            placeholder="Full name"
                                            value={details.name}
                                            onChange={(event) => setDetails({ ...details, name: event.target.value })}
                                            className={styles.input}
                                        />
                                    </label>
                                    <fieldset className={styles.radioGroup} style={{ flex: "0 0 auto" }}>
                                        <legend>Gender:</legend>
                                        <div className={styles.radios}>
                                            {["Male", "Female"].map((gender, i) => (
                                                <label key={gender} className={styles.radio}>
                                                    <input type="radio" name="gender" value={gender} required={i === 0} defaultChecked={draft?.fields.gender === gender}/>
                                                    {gender}
                                                </label>
                                            ))}
                                        </div>
                                    </fieldset>
                                </div>
                                <div className={styles.field}>
                                    <span id="phone-label">Phone number<span className={styles.req}>*</span></span>
                                    <div className={styles.phone} role="group" aria-labelledby="phone-label">
                                        <select
                                            name="phoneCode"
                                            aria-label="Country code"
                                            value={details.phoneCode}
                                            onChange={(event) => setDetails({ ...details, phoneCode: event.target.value })}
                                            className={styles.select}
                                        >
                                            {COUNTRY_CODES.map((code) => <option key={code} value={code}>{code}</option>)}
                                        </select>
                                        <input
                                            name="phone"
                                            type="tel"
                                            value={details.phone}
                                            onChange={(event) => setDetails({ ...details, phone: event.target.value })}
                                            required
                                            inputMode="tel"
                                            autoComplete={whoFor === "self" ? "tel-national" : "off"}
                                            pattern="[0-9 ]{6,15}"
                                            title="6 to 15 digits"
                                            placeholder="Phone number"
                                            aria-label="Phone number"
                                            className={styles.input}
                                        />
                                    </div>
                                </div>
                                <h2 className={styles.sectionTitle}>Extras (Optional)</h2>
                                <div className={styles.fieldRow} style={{ gap: "10px 50px" }}>
                                    {EXTRAS.map((extra) => (
                                        <label key={extra.value} className={styles.check}>
                                            <input type="checkbox" name={extra.value} defaultChecked={Boolean(draft?.fields[extra.value])}/>
                                            {extra.label}
                                        </label>
                                    ))}
                                </div>
                            </div>
                            {/* At the card's right edge, beside the details and above the buttons */}
                            <div className={styles.illustration} aria-hidden="true">
                                {isDriverKind(kind) ? (
                                    // The driver in the purple car, on its own blobs
                                    <Image src="/booking/driver-doodle.png" alt="" width={498} height={545} loading="eager" className={styles.doodle}/>
                                ) : (
                                    <>
                                        <Image src="/booking/blob-1.svg" alt="" width={242} height={216} className={styles.blob1}/>
                                        <Image src="/booking/blob-2.svg" alt="" width={281} height={219} className={styles.blob2} style={{ transform: "rotate(90deg)", transformOrigin: "center" }}/>
                                        <Image src="/booking/family.png" alt="" width={252} height={268} loading="eager" className={styles.family}/>
                                    </>
                                )}
                            </div>
                        </div>
                    </fieldset>

                    <fieldset ref={(el) => { stepRefs.current[S.location] = el; }} hidden={step !== S.location} style={{ border: "none", margin: 0, padding: 0 }}>
                        <StepHeading service={SERVICE_NAME[kind]} icon={kind} total={steps.length} step={S.location} {...(isAirport
                            ? { title: "Tell us about your flight", lead: "Pick your airport and the address we pick you up from or drop you at." }
                            : { title: "Where do you need the ride?", lead: "Enter your pickup and drop location to continue." })}/>
                        <div className={styles.columns}>
                            <div className={styles.stack}>
                                {isAirport && (
                                    <>
                                        <div className={styles.segment} role="radiogroup" aria-label="Are you flying out or landing?">
                                            {([["to", "Flying out"], ["from", "Landing"]] as const).map(([value, label]) => (
                                                <label key={value} className={styles.segmentOption}>
                                                    <input
                                                        type="radio"
                                                        name="airportDirection"
                                                        value={value}
                                                        checked={airportDirection === value}
                                                        onChange={() => setAirportDirection(value)}
                                                        className={styles.srOnly}
                                                    />
                                                    <AirportDirectionIcon direction={value}/>
                                                    {label}
                                                </label>
                                            ))}
                                        </div>
                                        <div className={styles.field}>
                                            <span id="airport-label">Airport<span className={styles.req}>*</span></span>
                                            <div className={styles.pillRow} role="radiogroup" aria-labelledby="airport-label">
                                                {AIRPORTS.map((a) => (
                                                    <label key={a.code} className={styles.pill}>
                                                        <input
                                                            type="radio"
                                                            name="airport"
                                                            value={a.code}
                                                            checked={airportCode === a.code}
                                                            onChange={() => setAirportCode(a.code)}
                                                            className={styles.srOnly}
                                                        />
                                                        {a.name} ({a.code})
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                        <div className={styles.field}>
                                            <span id="flight-type-label">Flight<span className={styles.req}>*</span></span>
                                            <div className={styles.pillRow} role="radiogroup" aria-labelledby="flight-type-label">
                                                {FLIGHT_TYPES.map(([value, label]) => (
                                                    <label key={value} className={styles.pill}>
                                                        <input
                                                            type="radio"
                                                            name="flightType"
                                                            value={value}
                                                            checked={flightType === value}
                                                            onChange={() => setFlightType(value)}
                                                            className={styles.srOnly}
                                                        />
                                                        {label}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                        <label className={styles.field}>
                                            <span>{airportDirection === "to" ? "Departing flight number (optional)" : "Arriving flight number (recommended)"}</span>
                                            <input name="flightNumber" autoCapitalize="characters" autoComplete="off" placeholder="e.g. EK 530" defaultValue={draft?.fields.flightNumber} className={styles.input}/>
                                            {airportDirection === "from" && (
                                                <span className={styles.hint}>We use it to follow delays, so your driver is there when you land.</span>
                                            )}
                                        </label>
                                    </>
                                )}
                                {(["from", "to"] as const).map((field) => field === airportField ? null : (
                                    <div key={field}>
                                        <PlaceSearch
                                            label={isAirport ? (field === "from" ? "Pick me up from" : "Drop me at") : field === "from" ? "Pickup Location" : "Drop Location"}
                                            placeholder="Search for address"
                                            icon={<PlaceIcon field={field}/>}
                                            value={field === "from" ? from : to}
                                            onChange={field === "from" ? setFrom : setTo}
                                            active={activeField === field}
                                            onFocus={() => setActiveField(field)}
                                        />
                                        <div className={styles.chips}>
                                            <button
                                                type="button"
                                                className={styles.chip}
                                                aria-expanded={landmarks[field]}
                                                onClick={() => setLandmarks({ ...landmarks, [field]: !landmarks[field] })}
                                            >
                                                Add landmark
                                            </button>
                                        </div>
                                        {landmarks[field] && (
                                            <input
                                                name={field === "from" ? "fromLandmark" : "toLandmark"}
                                                defaultValue={draft?.fields[field === "from" ? "fromLandmark" : "toLandmark"]}
                                                aria-label={`${field === "from" ? "Pickup" : "Drop"} landmark`}
                                                placeholder="e.g. Opposite the bus stand"
                                                className={`${styles.input} ${styles.landmark}`}
                                                style={{ width: "100%" }}
                                            />
                                        )}
                                    </div>
                                ))}
                                {kind === "companion" && (
                                    <label className={styles.field}>
                                        <span>Where to?<span className={styles.req}>*</span></span>
                                        <select name="companionPurpose" required defaultValue={draft?.fields.companionPurpose ?? ""} className={styles.select}>
                                            <option value="" disabled>Pick one</option>
                                            {COMPANION_PURPOSES.map((purpose) => (
                                                <option key={purpose.value} value={purpose.value}>{purpose.label}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                {isDriverKind(kind) && !isAirport && (
                                    <label className={styles.check}>
                                        <input
                                            type="checkbox"
                                            name="roundTrip"
                                            // The helper always brings the customer's own vehicle back
                                            checked={roundTrip}
                                            disabled={vehicleSource === "customer"}
                                            onChange={(event) => setRoundTripPicked(event.target.checked)}
                                        />
                                        Round trip (the driver waits and brings me back)
                                    </label>
                                )}
                            </div>
                            <div>
                                <p className={styles.mapHint}>
                                    Or click the map to set the <strong>{activeField === "from" ? "pickup" : "drop"}</strong> location
                                </p>
                                <div className={styles.mapBox}>
                                    <RideMap from={from} to={to} onMapPick={handleMapPick} minHeight={200}/>
                                </div>
                            </div>
                        </div>
                    </fieldset>

                    {!isAirport && (
                    <fieldset ref={(el) => { stepRefs.current[S.time] = el; }} hidden={step !== S.time} style={{ border: "none", margin: 0, padding: 0 }}>
                        <StepHeading service={SERVICE_NAME[kind]} icon={kind} total={steps.length} step={S.time} title="Select date and time" lead={`Choose when you need the ${who}.`}/>
                        <div className={styles.notice}>
                            <Image src="/booking/notice.svg" alt="" width={29} height={29}/>
                            <div>
                                <strong>{MIN_NOTICE_HOURS}-hour notice required</strong>
                                <span>Requests must be submitted at least {MIN_NOTICE_HOURS} hours in advance.</span>
                            </div>
                        </div>
                        {dateTimePicker}
                    </fieldset>
                    )}

                    <fieldset ref={(el) => { stepRefs.current[S.vehicle] = el; }} hidden={step !== S.vehicle} style={{ border: "none", margin: 0, padding: 0 }}>
                        <StepHeading service={SERVICE_NAME[kind]} icon={kind} total={steps.length} step={S.vehicle} {...(isAirport
                            ? { title: "Choose your car and pickup time", lead: "Pick the car and who's travelling, then the day and time." }
                            : { title: "Choose your vehicle", lead: `Select how ${traveller} travel.` })}/>
                        {isAirport ? (
                            // Option B: the car and who's travelling on the left, the day and time on the right
                                <div className={styles.carTime}>
                                    <div className={styles.carTimeColumn}>
                                        <h2 className={styles.sectionTitle}>Vehicle</h2>
                                        <div className={styles.carRows} role="radiogroup" aria-label="Vehicle">
                                            {([
                                                ["customer", "/booking/car-own.png", "My Own Car", "Charged per hour of driving"],
                                                ["ours", "/booking/car-lemmido.png", "Lemmido Vehicle", `Charged per km, ${LEMMIDO_SEATS} seats`],
                                            ] as const).map(([value, image, name, note]) => (
                                                <label key={value} className={styles.carRow}>
                                                    <input
                                                        type="radio"
                                                        name="vehicleSource"
                                                        value={value}
                                                        checked={vehicleSource === value}
                                                        onChange={() => setVehicleSource(value)}
                                                        className={styles.srOnly}
                                                    />
                                                    <Image src={image} alt="" width={68} height={44} className={styles.carRowImage}/>
                                                    <span className={styles.carRowText}>
                                                        <b>{name}</b>
                                                        <small>{note}</small>
                                                    </span>
                                                    {value === "ours" && (
                                                        <span className={styles.fitBadge} data-fits={groupFits}>{groupFits ? "Fits" : "Too small"}</span>
                                                    )}
                                                    <span className={styles.carRowDot} aria-hidden="true"/>
                                                </label>
                                            ))}
                                        </div>
                                        <h2 className={styles.sectionTitle}>Who&apos;s travelling?</h2>
                                        <div className={styles.flightGrid}>
                                            <label className={styles.flightField}>
                                                <TripIcon name="person"/>
                                                <span className={styles.flightBody}>
                                                    <span>Passengers</span>
                                                    <select name="passengers" value={passengers} onChange={(event) => setPassengers(Number(event.target.value))} className={styles.flightSelect}>
                                                        {countOptions(1, MAX_PASSENGERS).map((n) => <option key={n} value={n}>{n}</option>)}
                                                    </select>
                                                </span>
                                            </label>
                                            <label className={styles.flightField}>
                                                <TripIcon name="luggage"/>
                                                <span className={styles.flightBody}>
                                                    <span>Bags</span>
                                                    <select name="bags" value={bags} onChange={(event) => setBags(Number(event.target.value))} className={styles.flightSelect}>
                                                        {countOptions(0, MAX_BAGS).map((n) => <option key={n} value={n}>{n}</option>)}
                                                    </select>
                                                </span>
                                            </label>
                                        </div>
                                        {vehicleSource === "ours" && !groupFits && (
                                            <p className={styles.fitWarning} role="status">
                                                A Lemmido car takes {LEMMIDO_SEATS} passengers and about {LEMMIDO_BAGS} bags, and you have {plural(passengers, "passenger")} and {plural(bags, "bag")}. Choose My Own Car or add a note on the review step.
                                            </p>
                                        )}
                                        <div className={styles.notice}>
                                            <Image src="/booking/notice.svg" alt="" width={29} height={29}/>
                                            <div>
                                                <strong>{MIN_NOTICE_HOURS}-hour notice required</strong>
                                                <span>Book at least {MIN_NOTICE_HOURS} hours ahead. Times are India time.</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className={styles.carTimeColumn}>
                                        <h2 className={styles.sectionTitle}>
                                            {airportDirection === "to" ? "When should we pick you up?" : "When should we meet you?"}
                                        </h2>
                                        <p className={styles.hint}>
                                            {airportDirection === "to"
                                                ? "The time the driver arrives at your door. Leave enough time to reach the airport before check-in closes."
                                                : "The time the driver waits for you at arrivals. Allow time after landing for immigration and bags."}
                                        </p>
                                        {dateTimePicker}
                                    </div>
                                </div>
                        ) : (
                        <div className={styles.stack} style={{ marginTop: 20 }}>
                            <h2 className={styles.sectionTitle}>Vehicle</h2>
                            <div className={styles.vehicles} role="radiogroup" aria-label="Vehicle">
                                <label className={styles.vehicleCard}>
                                    <input
                                        type="radio"
                                        name="vehicleSource"
                                        value="customer"
                                        checked={vehicleSource === "customer"}
                                        onChange={() => setVehicleSource("customer")}
                                        className={styles.srOnly}
                                    />
                                    <Image src="/booking/car-own.png" alt="" width={174} height={112} className={styles.vehicleImage}/>
                                    <span className={styles.vehicleName}>My Own Car</span>
                                    <span className={styles.vehicleNote}>Our {who} drives your car and brings it back</span>
                                    <span className={styles.vehicleFoot}>Charged per hour of driving</span>
                                </label>
                                <label className={styles.vehicleCard}>
                                    <input
                                        type="radio"
                                        name="vehicleSource"
                                        value="ours"
                                        checked={vehicleSource === "ours"}
                                        onChange={() => setVehicleSource("ours")}
                                        className={styles.srOnly}
                                    />
                                    <Image src="/booking/car-lemmido.png" alt="" width={170} height={119} className={styles.vehicleImage}/>
                                    <span className={styles.vehicleName}>Lemmido Vehicle</span>
                                    <span className={styles.vehicleNote}>Car</span>
                                    <span className={styles.vehicleFoot}>
                                        Charged per km
                                        <span className={styles.seats}>
                                            <Image src="/booking/seats.svg" alt="" width={12} height={12}/>
                                            4 Seats
                                        </span>
                                    </span>
                                </label>
                            </div>
                            {/* Driver: a job over several days (the extras are on the first step) */}
                            {kind === "driver" && (
                                <div className={styles.days}>
                                    <Image src="/booking/calendar.svg" alt="" width={25} height={25}/>
                                    <span id="days-label">Multiple-day booking?</span>
                                    <span className={styles.stepperButtons} role="group" aria-labelledby="days-label">
                                        <button type="button" className={styles.iconButton} aria-label="One day fewer" disabled={days <= 1} onClick={() => setDays(days - 1)}>
                                            <Image src="/booking/minus.svg" alt="" width={20} height={20}/>
                                        </button>
                                        <output aria-live="polite">{days}</output>
                                        <button type="button" className={styles.iconButton} aria-label="One day more" disabled={days >= MAX_TRIP_DAYS} onClick={() => setDays(days + 1)}>
                                            <Image src="/booking/plus.svg" alt="" width={20} height={20}/>
                                        </button>
                                    </span>
                                </div>
                            )}
                        </div>
                        )}
                    </fieldset>

                    <fieldset ref={(el) => { stepRefs.current[REVIEW_STEP] = el; }} hidden={step !== REVIEW_STEP} style={{ border: "none", margin: 0, padding: 0 }}>
                        <StepHeading service={SERVICE_NAME[kind]} icon={kind} total={steps.length} step={REVIEW_STEP} title="Review" lead="Check all the details before proceeding."/>
                        <div className={styles.reviewGrid}>
                            <div className={styles.reviewColumn}>
                                <section className={styles.detailsCard}>
                                    <h2>Details</h2>
                                    <ReviewSection title="Passenger Details" onEdit={() => setStep(S.details)}>
                                        <span>{review.name}{review.gender ? `, ${review.gender}` : ""}</span>
                                        <span>{review.phoneCode} {review.phone}</span>
                                        <span className={styles.reviewMuted}>Booking for: {WHO_FOR.find((w) => w.value === whoFor)?.label}</span>
                                    </ReviewSection>
                                    <ReviewSection title="Location" onEdit={() => setStep(S.location)}>
                                        <ol className={styles.route}>
                                            <li className={styles.routeFrom}><PlaceLines address={from?.address} landmark={review.fromLandmark}/></li>
                                            <li className={styles.routeTo}><PlaceLines address={to?.address} landmark={review.toLandmark}/></li>
                                        </ol>
                                        {isAirport && (
                                            <span className={`${styles.reviewMuted} ${styles.afterPin}`}>
                                                {airportDirection === "to" ? "Flying out" : "Landing"}{review.flightType ? `, ${review.flightType}` : ""}{review.flightNumber ? `, flight ${review.flightNumber}` : ""}
                                                {review.passengers && <><br/>{plural(Number(review.passengers), "passenger")}, {plural(Number(review.bags), "bag")}</>}
                                            </span>
                                        )}
                                        {kind === "hospital_visit" && <span className={`${styles.reviewMuted} ${styles.afterPin}`}>Where to: Hospital</span>}
                                        {kind === "companion" && review.companionPurpose && (
                                            <span className={`${styles.reviewMuted} ${styles.afterPin}`}>
                                                Where to: {COMPANION_PURPOSES.find((p) => p.value === review.companionPurpose)?.label}
                                            </span>
                                        )}
                                    </ReviewSection>
                                    <ReviewSection title={isAirport ? "Pickup Time" : "Date & Time"} onEdit={() => setStep(timeStep)}>
                                        <span className={styles.dateRow}>
                                            <span className={styles.dateBadge}>
                                                <Image src="/booking/review-calendar.svg" alt="" width={15} height={17}/>
                                            </span>
                                            <span>
                                                {review.time && to12Hour(review.time)} {date && formatDay(date)}
                                                {endDate && ` to ${formatDay(endDate)} (${days} days)`}
                                            </span>
                                        </span>
                                        {hasOnSiteTime && <span className={`${styles.reviewMuted} ${styles.afterBadge}`}>{hoursField.label}: {formatHours(hours)}</span>}
                                    </ReviewSection>
                                    <ReviewSection title="Vehicle" onEdit={() => setStep(S.vehicle)}>
                                        <span className={styles.dateRow}>
                                            <span className={styles.dateBadge}><ServiceIcon name="driver"/></span>
                                            <span>{vehicleSource === "customer" ? "My Own Car" : "Lemmido Vehicle"}{roundTrip && !isAirport ? ", round trip" : ""}</span>
                                        </span>
                                        {EXTRAS.some((e) => review[e.value]) && (
                                            <span className={`${styles.reviewMuted} ${styles.afterBadge}`}>
                                                Extras: {EXTRAS.filter((e) => review[e.value]).map((e) => e.label).join(", ")}
                                            </span>
                                        )}
                                    </ReviewSection>
                                    {/* Inside the card, so both cards end level */}
                                    <label className={`${styles.field} ${styles.reviewSection} ${styles.reviewNotes}`}>
                                        Anything we should know?
                                        <textarea name="description" rows={2} placeholder="Seats, luggage, stops…" defaultValue={draft?.fields.description} className={styles.textarea}/>
                                    </label>
                                </section>
                            </div>
                            <PriceDetails
                                kind={kind}
                                state={tripState}
                                error={error}
                                country={country}
                                saving={saving}
                                overLimit={needsAdmin}
                                multiDay={isMultiDay}
                                requested={submitted !== null && submitted.booking.approvalMode !== "auto"}
                            />
                        </div>
                    </fieldset>

                    {step === DONE_STEP && submitted && (
                        <div>
                            <StepHeading
                                service={SERVICE_NAME[kind]}
                                icon={kind}
                                total={steps.length}
                                title={submitted.booking.approvalMode === "auto" ? "Payment" : "Request sent"}
                                lead="Complete the payment to book."
                            />
                            <div className={styles.done} role="status" style={{ marginTop: 20 }}>
                                <section className={styles.trip} aria-label="Your trip">
                                    <div className={styles.tripRoute}>
                                        <div className={styles.tripPlace}>
                                            <small>From</small>
                                            <PlaceLines address={submitted.from.address}/>
                                        </div>
                                        <span className={styles.tripLine} aria-hidden="true">
                                            <span className={styles.dateBadge}><ServiceIcon name="driver"/></span>
                                        </span>
                                        <div className={styles.tripPlace}>
                                            <small>To</small>
                                            <PlaceLines address={submitted.to.address}/>
                                        </div>
                                    </div>
                                    <dl className={styles.tripFacts}>
                                        <div>
                                            <dt>Date</dt>
                                            <dd>{formatDay(submitted.date)}{submitted.endDate ? ` to ${formatDay(submitted.endDate)}` : ""}</dd>
                                        </div>
                                        <div><dt>Pickup time</dt><dd>{to12Hour(submitted.time)} IST</dd></div>
                                        <div>
                                            <dt>Vehicle</dt>
                                            <dd>{submitted.vehicleSource === "customer" ? "My Own Car" : "Lemmido Vehicle"}{submitted.roundTrip && !isAirport ? ", round trip" : ""}</dd>
                                        </div>
                                        {submitted.serviceHours !== undefined && <div><dt>Service time</dt><dd>{formatHours(submitted.serviceHours)}</dd></div>}
                                        {submitted.waitingHours ? <div><dt>Waiting time</dt><dd>{formatHours(submitted.waitingHours)}</dd></div> : null}
                                    </dl>
                                </section>
                                <p className={styles.price} style={{ margin: 0 }}>
                                    {submitted.booking.approvalMode === "auto" && submitted.booking.quoteAmount !== null ? (
                                        <>
                                            <strong>To pay: {formatMoney(submitted.booking.quoteAmount, submitted.booking.currency)}</strong>
                                            Your booking is saved, and a {who} assigned, once it&apos;s paid.
                                        </>
                                    ) : (
                                        <>
                                            <strong>Price to follow</strong>
                                            An admin will check the booking and send you the price.
                                        </>
                                    )}
                                </p>
                                {submitted.booking.approvalMode === "auto" && submitted.booking.quoteAmount !== null && (
                                    <PayButton
                                        bookingId={submitted.booking.bookingId}
                                        label={`Pay ${formatMoney(submitted.booking.quoteAmount, submitted.booking.currency)}`}
                                        className={styles.btnNext}
                                        errorClassName={styles.error}
                                        autoStart
                                        onReadyChange={setCanLeavePayment}
                                        // The booking's page shows it confirmed, with the helper
                                        onSettled={() => router.push(`/dashboard/bookings/${encodeURIComponent(submitted.booking.bookingId)}`)}
                                    >
                                        <button type="button" className={styles.btnBack} onClick={() => goToStep(REVIEW_STEP)}>
                                            Change details
                                        </button>
                                    </PayButton>
                                )}
                            </div>
                        </div>
                    )}

                    {/* The review step shows it under its button, which can be far above this */}
                    {error && step !== REVIEW_STEP && <p role="alert" className={styles.error} style={{ marginTop: 20 }}>{error}</p>}

                    <div className={styles.footer}>
                        {step === DONE_STEP ? (
                            <span/>
                        ) : step === 0 ? (
                            <Link href="/" className={styles.btnBack}>
                                <Image src="/booking/arrow-right.svg" alt="" width={20} height={20}/>
                                Back
                            </Link>
                        ) : (
                            <button type="button" className={styles.btnBack} onClick={goBack} disabled={saving}>
                                <Image src="/booking/arrow-right.svg" alt="" width={20} height={20}/>
                                Back
                            </button>
                        )}
                        {step === DONE_STEP ? (
                            <Link href="/" className={styles.btnNext}>
                                Back to home
                                <Image src="/booking/arrow-right-white.svg" alt="" width={20} height={20}/>
                            </Link>
                        ) : step !== REVIEW_STEP && (
                            // The review step books from its price panel, so it only needs Back here
                            <button type="submit" className={styles.btnNext} disabled={saving || checking}>
                                {nextLabel}
                                <Image src="/booking/arrow-right-white.svg" alt="" width={20} height={20}/>
                            </button>
                        )}
                    </div>
                </form>
            </div>
            <ServiceAside service={kind}/>
            </div>
        </div>
    );
}

// One part of the review's Details card: its name and an Edit link that goes back
// to the step it came from, then what was entered
function ReviewSection({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
    return (
        <section className={styles.reviewSection}>
            <div className={styles.reviewHead}>
                <h3>{title}</h3>
                <button type="button" className={styles.editLink} onClick={onEdit} aria-label={`Edit ${title}`}>Edit</button>
            </div>
            <div className={styles.reviewBody}>{children}</div>
        </section>
    );
}

// A place as its name (the address up to the first comma) over the rest of the address
function PlaceLines({ address = "", landmark }: { address?: string; landmark?: string }) {
    const comma = address.indexOf(",");
    const name = comma === -1 ? address : address.slice(0, comma);
    const rest = comma === -1 ? "" : address.slice(comma + 1).trim();
    return (
        <>
            <span className={styles.placeName}>{name}</span>
            {(rest || landmark) && (
                <span className={styles.placeAddress}>{[rest, landmark && `Landmark: ${landmark}`].filter(Boolean).join(" · ")}</span>
            )}
        </>
    );
}

// 565 minutes as 9 hrs 25 mins
function formatDuration(minutes: number) {
    const total = Math.round(minutes);
    const h = Math.floor(total / 60);
    const m = total % 60;
    return [h > 0 && `${h} hr${h === 1 ? "" : "s"}`, (m > 0 || h === 0) && `${m} min${m === 1 ? "" : "s"}`].filter(Boolean).join(" ");
}

// Whether the customer travels both ways: a driver round trip, or a companion, who
// brings the customer home. Only a one-way driver drops them off and leaves.
function isCustomerRoundTrip(kind: Kind, trip: Trip) {
    return !isDriverKind(kind) || trip.roundTrip;
}

// The customer's drives, leaving out the legs to and from our base (they still count
// towards the 9 h limit and the price): pickup → destination, plus destination →
// pickup on a round trip. A trip without a return leg (a companion's) takes the way
// back to be as long as the way there.
function customerLegs(kind: Kind, trip: Trip) {
    const [there, back = there] = trip.legs.slice(1, -1);
    return isCustomerRoundTrip(kind, trip) ? [there!, back!] : [there!];
}

function customerDriveMinutes(kind: Kind, trip: Trip) {
    return customerLegs(kind, trip).reduce((sum, leg) => sum + leg.durationSeconds, 0) / 60;
}

function customerKm(kind: Kind, trip: Trip) {
    return customerLegs(kind, trip).reduce((sum, leg) => sum + leg.distanceMeters, 0) / 1000;
}

// The trip's price, how it's made up, and the button that books it
// overLimit: the job runs over 9 h or several days, which is why an admin prices it;
// multiDay: it's the several days; requested: the quote request has been sent
type PriceDetailsProps = {
    kind: Kind;
    state: ReturnType<typeof useTrip>;
    error: string | null;
    country: Country;
    saving: boolean;
    overLimit: boolean;
    multiDay: boolean;
    requested: boolean;
};

function PriceDetails({ kind, state, error, country, saving, overLimit, multiDay, requested }: PriceDetailsProps) {
    const trip = state.status === "done" ? state.trip : null;
    // Without an exchange rate the price stays in INR, as the backend books it
    const localCurrency = COUNTRIES.find((c) => c.code === country)!.currency;
    const currency = trip?.quotes[localCurrency] ? localCurrency : "INR";
    const quote = trip?.quotes[currency];
    const money = (amount: number) => formatMoney(amount, currency);
    // A one-way driver doesn't wait, so there's no waiting charge to show
    const showOnSite = trip !== null && (!isDriverKind(kind) || (trip.roundTrip && kind !== "airport_transfer"));
    const admin = quote?.approvalMode === "admin";

    return (
        <div className={styles.priceCard}>
            <h2>Price Details</h2>
            <CountrySelect disabled={saving || requested}/>
            {state.status === "loading" && <p className={styles.reviewMuted}>Working out the price…</p>}
            {state.status === "error" && <p className={styles.error}>Couldn&apos;t work out the price: {state.message}</p>}
            {trip && quote && (
                <>
                    <dl className={styles.priceRows}>
                        <div><dt>Distance</dt><dd>{customerKm(kind, trip).toFixed(1)} km</dd></div>
                        <div>
                            <dt>Duration{isCustomerRoundTrip(kind, trip) ? <small>round trip</small> : <small>one way</small>}</dt>
                            <dd>{formatDuration(customerDriveMinutes(kind, trip))}</dd>
                        </div>
                        {showOnSite && (
                            <div>
                                <dt>{isDriverKind(kind) ? "Waiting time" : "Service hours"}</dt>
                                <dd>{formatDuration(trip.onSiteMinutes)}</dd>
                            </div>
                        )}
                        {quote.approvalMode === "auto" && (
                            <>
                                <div>
                                    {/* Just the amount: the billed km and driving hours include the legs to and from our base */}
                                    <dt>Travel Charge</dt>
                                    <dd>{money(quote.travelAmount)}</dd>
                                </div>
                                {showOnSite && (
                                    <div>
                                        <dt>
                                            {isDriverKind(kind) ? "Waiting Charge" : "Service Charge"}
                                            <small>{quote.billedOnSiteHrs} h at {money(quote.overrunRate)}</small>
                                        </dt>
                                        <dd>{money(quote.onSiteAmount)}</dd>
                                    </div>
                                )}
                            </>
                        )}
                    </dl>
                    {/* The price isn't known until the team sends a quote */}
                    {quote.approvalMode === "admin" && (
                        <div className={styles.total}>
                            <span>Total</span>
                            <strong className={styles.totalPending}>To be quoted</strong>
                        </div>
                    )}
                    {quote.approvalMode === "admin" ? (
                        // Once the request is sent, the confirmation takes the place of why it needs a quote
                        requested ? <QuoteSubmitted/> : <p className={styles.approval}>
                            {multiDay
                                ? "The Lemmido team will share a quote with you, as the booking is for multiple days."
                                : overLimit
                                    ? "Admin approval is required for this service as it is away from the base location"
                                    : "Admin approval is required for this service."}
                        </p>
                    ) : (
                        <>
                            <div className={styles.total}>
                                <span>Total</span>
                                <strong>{money(quote.amount)}</strong>
                            </div>
                            <p className={styles.reviewMuted} style={{ fontSize: 12, margin: 0 }}>
                                If the job runs over, extra time is {money(quote.overrunRate)} per hour.
                            </p>
                        </>
                    )}
                </>
            )}
            {requested ? (
                <>
                    <button type="button" className={`${styles.btnNext} ${styles.btnSubmitted}`} disabled style={{ alignSelf: "flex-start" }}>
                        Submitted
                    </button>
                </>
            ) : (
                <>
                    <button type="submit" className={styles.btnNext} disabled={saving || !quote} style={{ alignSelf: "flex-start" }}>
                        {saving ? "Booking…" : admin ? "Request Quote" : "Proceed to Payment"}
                        <Image src="/booking/arrow-right-white.svg" alt="" width={20} height={20}/>
                    </button>
                    {error && (
                        <p role="alert" className={styles.error} style={{ margin: 0 }}>
                            {error}
                        </p>
                    )}
                    {admin && <p className={styles.payNote}>No payment now. You&apos;ll get a quote by email and pay only if you accept it.</p>}
                </>
            )}
        </div>
    );
}
