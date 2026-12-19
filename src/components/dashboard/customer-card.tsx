import type { ReactNode } from "react";
import { Phone, WhatsApp } from "../landing/icons";
import styles from "./customer-card.module.css";

// Who booked: shown to the helper (their job) and admins (the booking page)
export type CustomerInfo = {
    name: string | null;
    phoneNumber: string | null;
    email?: string | null;
    // ISO country code, e.g. "IN"
    country?: string | null;
    image?: string | null;
};

// "IN" → "🇮🇳 India"; an unknown code is shown as it is
function countryName(code: string) {
    const upper = code.trim().toUpperCase();
    let name = upper;
    try {
        name = new Intl.DisplayNames(["en"], { type: "region" }).of(upper) ?? upper;
    } catch {
        // Not a region code Intl knows
    }
    const flag = /^[A-Z]{2}$/.test(upper)
        ? String.fromCodePoint(...[...upper].map((c) => 0x1f1a5 + c.charCodeAt(0)))
        : "";
    return flag ? `${flag} ${name}` : name;
}

// Country from the phone number's dialling code, for customers who haven't given one.
// The countries Lemmido's customers mostly call from; +1 is shown as the US.
const DIAL_CODES: [string, string][] = [
    ["971", "AE"], ["966", "SA"], ["974", "QA"], ["965", "KW"], ["968", "OM"], ["973", "BH"],
    ["353", "IE"], ["91", "IN"], ["44", "GB"], ["61", "AU"], ["64", "NZ"], ["65", "SG"],
    ["60", "MY"], ["49", "DE"], ["33", "FR"], ["39", "IT"], ["31", "NL"], ["41", "CH"],
    ["46", "SE"], ["47", "NO"], ["45", "DK"], ["27", "ZA"], ["81", "JP"], ["1", "US"],
];

function countryFromPhone(phone: string | null) {
    const digits = phone?.startsWith("+") ? phone.slice(1).replace(/\D/g, "") : "";
    return DIAL_CODES.find(([code]) => digits.startsWith(code))?.[1] ?? null;
}

// A friendly cartoon head and shoulders, for customers without a photo
function DefaultAvatar() {
    return (
        <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
            <rect width="64" height="64" fill="#e8eefc"/>
            {/* Shoulders */}
            <path d="M10 64c1-11 10-17 22-17s21 6 22 17z" fill="#5b6bd6"/>
            <path d="M27 47h10l-5 7z" fill="#fff" opacity="0.85"/>
            {/* Neck and face */}
            <rect x="27.5" y="38" width="9" height="10" rx="4" fill="#e9b48f"/>
            <ellipse cx="32" cy="29" rx="12" ry="13" fill="#f6c9a5"/>
            {/* Ears */}
            <circle cx="20" cy="30" r="2.6" fill="#f1bb94"/>
            <circle cx="44" cy="30" r="2.6" fill="#f1bb94"/>
            {/* Hair */}
            <path d="M19.5 27c-1-9 5-15 12.5-15s14 5 12.5 15c-2-4-5-6.5-9-7-4 3-10 4.5-16 7z" fill="#3a2a22"/>
            {/* Eyes, cheeks and smile */}
            <circle cx="27" cy="30" r="1.5" fill="#2b2f44"/>
            <circle cx="37" cy="30" r="1.5" fill="#2b2f44"/>
            <circle cx="24.5" cy="34.5" r="2" fill="#f19c93" opacity="0.55"/>
            <circle cx="39.5" cy="34.5" r="2" fill="#f19c93" opacity="0.55"/>
            <path d="M28.5 35.5q3.5 3 7 0" stroke="#2b2f44" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
        </svg>
    );
}

function MailIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2"/>
            <path d="m3 7 9 6 9-6"/>
        </svg>
    );
}

function GlobeIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/>
            <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>
        </svg>
    );
}

// A person's block: a small grey heading ("Customer", "Your driver"…), a large photo
// (or the cartoon stand-in) with their name and phone, WhatsApp and call buttons, then
// their email and country along the bottom. `badge` goes under the name (e.g.
// "Verified Lemmido driver"), `extra` under the phone (e.g. the live-location line).
// `smallName`: a smaller name, for the helper's card on the customer's booking page.
// `placeholder`: a stand-in before anyone's assigned: the name and phone are blurred, the
// buttons do nothing, and screen readers get this text instead.
// Used for the customer (helper and admin views) and the helper (customer view).
export default function CustomerCard({
    customer,
    extra,
    className,
    title = "Customer",
    badge,
    headingId = "customer-heading",
    smallName = false,
    placeholder,
}: {
    customer: CustomerInfo;
    extra?: ReactNode;
    className?: string;
    title?: string;
    badge?: string;
    headingId?: string;
    smallName?: boolean;
    placeholder?: string;
}) {
    const name = customer.name || (title === "Customer" ? "Unnamed customer" : title);
    const country = customer.country || countryFromPhone(customer.phoneNumber);
    return (
        <section className={className ? `${styles.card} ${className}` : styles.card} aria-labelledby={headingId}>
            <h2 id={headingId} className={styles.heading}>{title}</h2>
            <div className={styles.person}>
                <span className={styles.avatar}>
                    {customer.image
                        // eslint-disable-next-line @next/next/no-img-element -- any host's profile photo
                        ? <img src={customer.image} alt=""/>
                        : <DefaultAvatar/>}
                </span>
                <div className={styles.text}>
                    {placeholder && <span className={styles.srOnly}>{placeholder}</span>}
                    <strong className={`${styles.name}${smallName ? ` ${styles.smallName}` : ""}${placeholder ? ` ${styles.blurred}` : ""}`} aria-hidden={placeholder ? true : undefined}>{name}</strong>
                    {badge && <span className={styles.badge}>{badge}</span>}
                    {customer.phoneNumber && <span className={placeholder ? styles.blurred : undefined} aria-hidden={placeholder ? true : undefined}>{customer.phoneNumber}</span>}
                    {extra}
                </div>
                {placeholder && (
                    <div className={styles.buttons} aria-hidden="true">
                        <span className={`${styles.whatsapp} ${styles.disabled}`}><WhatsApp size={18}/></span>
                        <span className={`${styles.call} ${styles.disabled}`}><Phone size={16}/></span>
                    </div>
                )}
                {!placeholder && customer.phoneNumber && (
                    <div className={styles.buttons}>
                        <a
                            href={`https://wa.me/${customer.phoneNumber.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.whatsapp}
                            aria-label={`WhatsApp ${name}`}
                        >
                            <WhatsApp size={18}/>
                        </a>
                        <a href={`tel:${customer.phoneNumber}`} className={styles.call} aria-label={`Call ${name}`}>
                            <Phone size={16}/>
                        </a>
                    </div>
                )}
            </div>
            {(customer.email || country) && (
                <ul className={styles.meta}>
                    {customer.email && (
                        <li>
                            <MailIcon/>
                            <a href={`mailto:${customer.email}`}>{customer.email}</a>
                        </li>
                    )}
                    {country && (
                        <li>
                            <GlobeIcon/>
                            <span>{countryName(country)}</span>
                        </li>
                    )}
                </ul>
            )}
        </section>
    );
}
