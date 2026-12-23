import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "./icons";
import { SERVICE_INCLUDED, type IncludedService } from "../service-included";
import styles from "./landing.module.css";

const services: { id: IncludedService; href: string; headline: string; title: string; text: string; image: string }[] = [
    {
        id: "driver",
        href: "/driver",
        headline: "Get there safely, every time",
        title: "Driver",
        text: "A careful driver, in your car or ours.",
        image: "/landing/driver-kerala.jpg",
    },
    {
        id: "airport_transfer",
        href: "/airport_transfer",
        headline: "Arrivals and departures, sorted",
        title: "Airport transfer",
        text: "To or from the airport, on time, with a careful driver.",
        image: "/landing/hero-airport-pickup.jpg",
    },
    {
        id: "companion",
        href: "/companion",
        headline: "A friend by their side",
        title: "Companion",
        text: "We take you there, stay by your side, and bring you home.",
        image: "/landing/companion-paperwork.webp",
    },
    {
        id: "guided_tour",
        href: "/guided_tours",
        headline: "Trips they’ll always remember",
        title: "Guided tour",
        text: "Pilgrimages and trips, with someone looking after you.",
        image: "/landing/tour-helper-hills.webp",
    },
    {
        id: "hospital_visit",
        href: "/hospital_visit",
        headline: "Never alone at the hospital",
        title: "Hospital visit",
        text: "Check-ups and appointments, with someone by their side.",
        image: "/landing/hospital-visit-helper.webp",
    },
    {
        id: "property",
        href: "/property_management",
        headline: "Your home, looked after",
        title: "Property Checker",
        text: "We look after your home while you're away.",
        image: "/landing/service-property.jpg",
    },
];

// All six services as big cards, one per row, in this order: Driver, Airport transfer,
// Companion, Guided tour, Hospital visit, Property Checker. Each card has its photo on
// one side and, on the other, the service's name as a small label, a headline, its
// description, what it includes and a Book button. Every second card is mirrored
// (photo on the right, Book on the left). A card lifts and fills with the light
// purple-to-pink gradient on hover or keyboard focus.
export default function ServicesGrid() {
    return (
        <ul className={styles.serviceGrid}>
            {services.map((service) => (
                <li key={service.title} className={styles.serviceCard}>
                    <div className={styles.serviceImage}>
                        <Image src={service.image} alt="" fill loading="eager" sizes="(min-width: 960px) 520px, 46vw"/>
                    </div>
                    <div className={styles.serviceBody}>
                        <p className={styles.serviceTag}>{service.title}</p>
                        <h3>{service.headline}</h3>
                        <p className={styles.serviceText}>{service.text}</p>
                        <ul className={styles.serviceIncluded} aria-label={`What's included with ${service.title}`}>
                            {SERVICE_INCLUDED[service.id].map((item) => (
                                <li key={item}>
                                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>
                                    {item}
                                </li>
                            ))}
                        </ul>
                        <Link href={service.href} className={styles.serviceButton} aria-label={`Book ${service.title}`}>
                            Book
                            <ArrowRight size={14}/>
                        </Link>
                    </div>
                </li>
            ))}
        </ul>
    );
}
