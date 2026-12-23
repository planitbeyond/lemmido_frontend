import Image from "next/image";
import { WHATSAPP_URL } from "../landing/site-header";
import { ServiceIcon, type ServiceIconName } from "./booking-shared";
import styles from "./booking-wizard.module.css";

// What each service is, shown beside its booking form
const SERVICES: Record<ServiceIconName, { title: string; image: string; alt: string; text: string; included: string[] }> = {
    companion: {
        title: "Companion",
        image: "/landing/companion-paperwork.webp",
        alt: "A companion helping an elderly man fill in a form",
        text: "A friendly, verified companion for your parents’ errands and outings. We take them there, stay by their side, and bring them home.",
        included: [
            "Pickup from home and drop back",
            "Stays with them the whole time",
            "Help with shopping, bank visits and errands",
            "Live updates sent to you",
        ],
    },
    driver: {
        title: "Driver",
        image: "/landing/driver-kerala.jpg",
        alt: "A smiling driver holding the car door open outside a Kerala home",
        text: "A careful, verified driver for any journey, in your own car or ours, for a few hours or several days.",
        included: [
            "Verified, experienced drivers",
            "Your car or one of ours",
            "Hourly or multi-day trips",
            "Live trip tracking",
        ],
    },
    hospital_visit: {
        title: "Hospital visit",
        image: "/landing/hospital-visit-helper.webp",
        alt: "A helper with an elderly woman talking with her doctor at a clinic",
        text: "Check-ups, tests and appointments, with someone by their side from the moment they leave home until they’re back.",
        included: [
            "Pickup from home and drop back",
            "Help with registration and queues",
            "Stays with them through the visit",
            "Updates shared with you after",
        ],
    },
    airport_transfer: {
        title: "Airport transfer",
        image: "/landing/hero-airport-pickup.jpg",
        alt: "Suitcases loaded into a car's open boot at the airport, a plane taking off behind",
        text: "To or from the airport, on time, with a careful driver, so arriving home or flying out is one less thing to worry about.",
        included: [
            "Pickup or drop at the airport",
            "Verified, careful drivers",
            "Your car or one of ours",
            "Live trip tracking",
        ],
    },
    property: {
        title: "Property checker",
        image: "/landing/service-property.jpg",
        alt: "A property checker looking over a house with its owner",
        text: "We look after your home while you’re away, with regular checks so you always know all is well.",
        included: [
            "Visits to your property",
            "Photo updates after each visit",
            "Repairs and issues reported to you",
            "Verified staff only",
        ],
    },
};

// Mirrors "Our Process" on the landing page
const NEXT_STEPS = [
    "Tell us what you need",
    "Get your quote",
    "We assign a verified helper",
    "Track live on the day",
];

// The card beside a booking form that describes the service being booked: a photo,
// what it is, what's included, what happens next and a way to ask first
export default function ServiceAside({ service }: { service: ServiceIconName }) {
    const info = SERVICES[service];

    return (
        <aside className={styles.aside} aria-labelledby="service-aside-title">
            <div className={styles.asidePhoto}>
                <Image src={info.image} alt={info.alt} fill sizes="(min-width: 1100px) 340px, 90vw"/>
                <span className={styles.asideTag}>
                    <ServiceIcon name={service} className={styles.asideTagIcon}/>
                    {info.title}
                </span>
            </div>

            <div className={styles.asideBody}>
                <h2 id="service-aside-title" className={styles.asideTitle}>About this service</h2>
                <p className={styles.asideText}>{info.text}</p>

                <h3 className={styles.asideHeading}>What’s included</h3>
                <ul className={styles.asideChecks}>
                    {info.included.map((item) => (
                        <li key={item}>
                            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>
                            {item}
                        </li>
                    ))}
                </ul>

                <h3 className={styles.asideHeading}>What happens next</h3>
                <ol className={styles.asideSteps}>
                    {NEXT_STEPS.map((step) => <li key={step}>{step}</li>)}
                </ol>

                <div className={styles.asideHelp}>
                    <p><strong>Prefer to talk first?</strong> We’re happy to answer any questions.</p>
                    <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={styles.asideButton}>
                        Chat on WhatsApp
                    </a>
                </div>
            </div>
        </aside>
    );
}
