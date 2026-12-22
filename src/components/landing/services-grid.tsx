import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "./icons";
import styles from "./landing.module.css";

const services: { href: string; title: string; text: string; image: string }[] = [
    {
        href: "/companion",
        title: "Companion",
        text: "We take you there, stay by your side, and bring you home.",
        image: "/landing/service-companion.jpg",
    },
    {
        href: "/guided_tours",
        title: "Guided tour",
        text: "Pilgrimages and trips, with someone looking after you.",
        image: "/landing/service-tour-family.jpg",
    },
    {
        href: "/driver",
        title: "Driver",
        text: "A careful driver, in your car or ours.",
        image: "/landing/driver.jpg",
    },
    {
        href: "/airport_transfer",
        title: "Airport transfer",
        text: "To or from the airport, on time, with a careful driver.",
        // A landed plane at the gate, from Unsplash (unsplash.com/photos/Gauk-pFdvKk, Unsplash License)
        image: "/landing/service-airport.jpg",
    },
    {
        href: "/hospital_visit",
        title: "Hospital visit",
        text: "Check-ups and appointments, with someone by their side.",
        image: "/landing/service-hospital.jpg",
    },
    {
        href: "/property_management",
        title: "Property Checker",
        text: "We look after your home while you're away.",
        image: "/landing/service-property.jpg",
    },
];

// All six services as a grid of cards: one per row on phones, two on tablets, and
// three across in two rows on desktop. Each card has its photo on one side and its
// name, details and Book button on the other. Alternate rows are mirrored (photo on the
// right, Book on the left) so the grid reads symmetrically. A card lifts and fills with
// the light purple-to-pink gradient on hover or keyboard focus.
export default function ServicesGrid() {
    return (
        <ul className={styles.serviceGrid}>
            {services.map((service) => (
                <li key={service.title} className={styles.serviceCard}>
                    <div className={styles.serviceImage}>
                        <Image src={service.image} alt="" fill loading="eager" sizes="(min-width: 960px) 160px, (min-width: 640px) 20vw, 40vw"/>
                    </div>
                    <div className={styles.serviceBody}>
                        <h3>{service.title}</h3>
                        <p>{service.text}</p>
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
