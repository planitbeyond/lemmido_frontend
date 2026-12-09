// Pieces the booking wizards share: the ride form (companion, driver) and the property form

import Image from "next/image";
import styles from "./booking-wizard.module.css";

export type WhoFor = "self" | "parents" | "other";

export const WHO_FOR: { value: WhoFor; label: string; icon: string }[] = [
    { value: "self", label: "My Self", icon: "/booking/who-self.svg" },
    { value: "parents", label: "My Parents", icon: "/booking/who-parents.svg" },
    { value: "other", label: "Someone Else", icon: "/booking/who-other.svg" },
];

// Most customers book from abroad for family in Kerala
export const COUNTRY_CODES = ["+91", "+971", "+966", "+974", "+965", "+968", "+973", "+44", "+1", "+61", "+64", "+65", "+60", "+49", "+353"];

export type Details = { name: string; phoneCode: string; phone: string };

export const EMPTY_DETAILS: Details = { name: "", phoneCode: "+91", phone: "" };

// The signed-in customer's own phone, for a booking for themselves. The name is left for
// them to type: the account's name is often just their username. The phone is
// E.164 from Cognito (+919876543210), split into one of our country codes and the rest.
export function accountDetails(user: { phoneNumber?: string | null } | undefined): Details {
    if (!user) return EMPTY_DETAILS;
    const phoneNumber = user.phoneNumber ?? "";
    // Longest first, so +971 isn't read as +97 or +9
    const code = [...COUNTRY_CODES].sort((a, b) => b.length - a.length).find((c) => phoneNumber.startsWith(c));
    return {
        name: "",
        phoneCode: code ?? EMPTY_DETAILS.phoneCode,
        phone: code ? phoneNumber.slice(code.length) : "",
    };
}

// Small outline icons for the service named above each step's heading, drawn in the
// text colour (currentColor) on a 16px grid
export type ServiceIconName = "driver" | "companion" | "hospital_visit" | "airport_transfer" | "property";

const SERVICE_ICON_PATHS: Record<ServiceIconName, React.ReactNode> = {
    // A car from the front
    driver: (
        <>
            <path d="M3 9.5 4.4 5.6A1.5 1.5 0 0 1 5.8 4.6h4.4a1.5 1.5 0 0 1 1.4 1L13 9.5"/>
            <rect x="2" y="9.5" width="12" height="3.5" rx="1"/>
            <path d="M4 13v1.5M12 13v1.5"/>
            <circle cx="4.75" cy="11.25" r=".6" fill="currentColor" stroke="none"/>
            <circle cx="11.25" cy="11.25" r=".6" fill="currentColor" stroke="none"/>
        </>
    ),
    // Two people side by side
    companion: (
        <>
            <circle cx="5.5" cy="5" r="2"/>
            <circle cx="11" cy="5.5" r="1.7"/>
            <path d="M1.75 13.5a3.75 3.75 0 0 1 7.5 0"/>
            <path d="M9.6 9.9A3.2 3.2 0 0 1 14.25 13"/>
        </>
    ),
    // A medical cross in a rounded square
    hospital_visit: (
        <>
            <rect x="2" y="2" width="12" height="12" rx="3"/>
            <path d="M8 5v6M5 8h6"/>
        </>
    ),
    // A plane, nose up and to the right: drawn pointing straight up (rounded nose,
    // swept wings, small tailplane), then turned 45° about the centre
    airport_transfer: (
        <g transform="rotate(45 8 8)">
            <path d="M8 1.25c.75 0 1.25.75 1.25 1.75V6l4.75 3v1.5L9.25 9.25V12l1.5 1.25v1.25L8 13.9l-2.75.6v-1.25L6.75 12V9.25L2 10.5V9l4.75-3V3c0-1 .5-1.75 1.25-1.75Z"/>
        </g>
    ),
    // A house
    property: (
        <>
            <path d="M2 7.5 8 2.5l6 5"/>
            <path d="M3.5 6.5V14h9V6.5"/>
            <path d="M6.5 14v-4h3v4"/>
        </>
    ),
};

export function ServiceIcon({ name, className }: { name: ServiceIconName; className?: string }) {
    return (
        <svg
            className={className}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {SERVICE_ICON_PATHS[name]}
        </svg>
    );
}

// A step's heading: the service being booked (with its icon) and "Step 2 of 6" on one
// line above the title, and what to do under it. Without `step` (e.g. once the booking
// is sent) there's no count.
export function StepHeading({ service, icon, step, total, title, lead }: {
    service: string;
    icon: ServiceIconName;
    step?: number;
    total: number;
    title: string;
    lead: string;
}) {
    return (
        <header className={styles.stepHead}>
            <p className={styles.service}>
                <ServiceIcon name={icon} className={styles.serviceMark}/>
                {service}
                {step !== undefined && <span className={styles.stepOf}> · Step {step + 1} of {total}</span>}
            </p>
            <h1 className={styles.heading}>{title}</h1>
            <p className={styles.lead}>{lead}</p>
        </header>
    );
}

// The steps across the top. With onStepClick, a completed step is a button that goes
// back to it (every step stays mounted, so nothing entered is lost).
export function Stepper({ steps, step, onStepClick }: { steps: string[]; step: number; onStepClick?: (step: number) => void }) {
    return (
        <ol className={styles.stepper} style={{ "--steps": steps.length } as React.CSSProperties}>
            {steps.map((label, i) => {
                const done = i < step;
                const state = done ? styles.stepDone : i === step ? styles.stepCurrent : "";
                const content = (
                    <>
                        {done
                            ? <Image src="/booking/step-done.svg" alt="" width={29} height={29} className={styles.stepCircle}/>
                            : <span className={styles.stepCircle}>{i + 1}</span>}
                        {label}
                        {done && <span className={styles.srOnly}> (done)</span>}
                    </>
                );
                return (
                    <li key={label} className={`${styles.step} ${state}`} aria-current={i === step ? "step" : undefined}>
                        {done && onStepClick ? (
                            <button type="button" className={styles.stepButton} onClick={() => onStepClick(i)} aria-label={`Go back to ${label}`}>
                                {content}
                            </button>
                        ) : content}
                    </li>
                );
            })}
        </ol>
    );
}

// Shown once a request that needs a quote is sent: nothing is paid on the site,
// the team prices it and emails the quote
export function QuoteSubmitted({ className }: { className?: string }) {
    return (
        <p role="status" className={className ? `${styles.approval} ${className}` : styles.approval}>
            Your quote request is submitted. The Lemmido team will share a quote with you by email.
        </p>
    );
}

// The pin left of an address box: the pickup's (also a single address's) or the drop's
export function PlaceIcon({ field }: { field: "from" | "to" }) {
    return field === "from" ? (
        <span className={styles.placeIcon}>
            <Image src="/booking/pickup-circle.svg" alt="" width={30} height={30}/>
            <Image src="/booking/pickup-pin.svg" alt="" width={15} height={20}/>
        </span>
    ) : (
        <span className={styles.placeIcon}>
            <Image src="/booking/drop-icon.svg" alt="" width={30} height={30}/>
        </span>
    );
}

// The airport transfer's two directions: the standard airport take-off and landing
// signs, from Google's Material Symbols ("flight_takeoff" and "flight_land", rounded,
// weight 400; Apache License 2.0). Solid, so they stay clear at the cards' 26px.
const AIRPORT_DIRECTION_PATHS = {
    to: "M822-501 230-342q-20 5-38-2.5T163-369L66-530q-8-14-2-29.5T86-580l19-5q8-2 16.5-.5T136-579l103 87 165-45-177-236q-13-17-6-38.5t28-26.5l18-5q10-2 19.5 0t17.5 9l294 246 184-50q29-7 53.5 8t32.5 44q8 28-5.5 52.5T822-501ZM150-120q-13 0-21.5-8.5T120-150q0-13 8.5-21.5T150-180h660q13 0 21.5 8.5T840-150q0 13-8.5 21.5T810-120H150Z",
    from: "M150-120q-13 0-21.5-8.5T120-150q0-13 8.5-21.5T150-180h660q13 0 21.5 8.5T840-150q0 13-8.5 21.5T810-120H150Zm603-209L164-498q-20-5-32-21t-12-36v-189q0-17 13.5-27t29.5-5l19 5q8 2 14 8t9 14l44 127 164 47-30-294q-2-22 15-36t38-8l17 5q10 3 17.5 9.5T481-882l125 363 183 52q22 7 36.5 25.5T840-398q0 32-25.5 56T753-329Z",
};

export function AirportDirectionIcon({ direction, className }: { direction: "to" | "from"; className?: string }) {
    return (
        <svg className={className} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
            <path d={AIRPORT_DIRECTION_PATHS[direction]}/>
        </svg>
    );
}
