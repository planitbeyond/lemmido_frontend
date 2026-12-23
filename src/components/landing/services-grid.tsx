import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "./icons";
import styles from "./landing.module.css";

const services: { href: string; headline: string; title: string; text: string; image: string }[] = [
    {
        href: "/driver",
        headline: "Get there safely, every time",
        title: "Driver",
        text: "A careful, verified driver for any journey, in your car or ours. Book by the hour or for several days, and follow every trip live.",
        image: "/landing/driver-kerala.jpg",
    },
    {
        href: "/airport_transfer",
        headline: "Arrivals and departures, sorted",
        title: "Airport transfer",
        text: "On-time pickups and drops at the airport, with a careful, verified driver. Track the journey live, wherever you are.",
        image: "/landing/hero-airport-pickup.jpg",
    },
    {
        href: "/companion",
        headline: "A friend by their side",
        title: "Companion",
        text: "We take your parents there, stay by their side, and bring them home. Help with shopping and errands, with updates sent to you.",
        image: "/landing/companion-paperwork.webp",
    },
    {
        href: "/guided_tours",
        headline: "Trips they’ll always remember",
        title: "Guided tour",
        text: "Pilgrimages and family trips with a helper by your side. We arrange the travel and keep family abroad updated.",
        image: "/landing/tour-helper-hills.webp",
    },
    {
        href: "/hospital_visit",
        headline: "Never alone at the hospital",
        title: "Hospital visit",
        text: "Check-ups and appointments with someone by their side, from pickup to registration and queues, with updates after every visit.",
        image: "/landing/hospital-visit-helper.webp",
    },
    {
        href: "/property_management",
        headline: "Your home, looked after",
        title: "Property Checker",
        text: "We look after your home while you’re away, with regular visits, photo updates and any repairs reported to you.",
        image: "/landing/service-property.jpg",
    },
];

// All six services as big cards, one per row, in this order: Driver, Airport transfer,
// Companion, Guided tour, Hospital visit, Property Checker. Each card has its photo on
// one side and, on the other, the service's name as a small label, a headline, its
// description and a Book now button on the left. Every second card
// is mirrored (photo on the right). A card lifts and fills with the light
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
                        <Link href={service.href} className={styles.serviceButton} aria-label={`Book ${service.title}`}>
                            Book now
                            <ArrowRight size={12}/>
                        </Link>
                    </div>
                </li>
            ))}
        </ul>
    );
}
