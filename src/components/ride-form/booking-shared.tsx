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
    // A plane, nose up and to the right
    airport_transfer: (
        <>
            <path d="M14 2 9.5 6.5"/>
            <path d="M9.5 6.5 3 5 2 6l5 3-2.5 2.5H3L2 12.5l2.5 1 1 2.5 1-1v-1.5L9 11l3 5 1-1-1.5-6.5L14 2"/>
        </>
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
