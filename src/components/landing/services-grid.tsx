import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "./icons";
import styles from "./landing.module.css";

const services: { href: string; title: string; text: string; image: string }[] = [
    {
        href: "/driver",
        title: "Driver",
        text: "A careful driver, in your car or ours.",
        image: "/landing/driver-kerala.jpg",
    },
    {
        href: "/airport_transfer",
        title: "Airport transfer",
        text: "To or from the airport, on time, with a careful driver.",
        image: "/landing/hero-airport-pickup.jpg",
    },
    {
        href: "/companion",
        title: "Companion",
        text: "We take you there, stay by your side, and bring you home.",
        image: "/landing/companion-paperwork.webp",
    },
    {
        href: "/guided_tours",
        title: "Guided tour",
        text: "Pilgrimages and trips, with someone looking after you.",
        image: "/landing/tour-helper-hills.webp",
    },
    {
        href: "/hospital_visit",
        title: "Hospital visit",
        text: "Check-ups and appointments, with someone by their side.",
        image: "/landing/hospital-visit-helper.webp",
    },
    {
        href: "/property_management",
        title: "Property Checker",
        text: "We look after your home while you're away.",
        image: "/landing/service-property.jpg",
    },
];

// All six services as cards, in this order: Driver, Airport transfer, Companion,
// Guided tour, Hospital visit, Property Checker. On desktop they sit three to a row,
// with the middle card of each row raised a little above the two beside it. The 2nd
// row mirrors the 1st (photo on the right, Book on the left), and in it Guided tour is
// wider and Hospital visit and Property Checker narrower. Tablets show two to a
// row, mirrored about the centre, and phones one per row, alternating sides. A card
// lifts and fills with the light purple-to-pink gradient on hover or keyboard focus.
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
