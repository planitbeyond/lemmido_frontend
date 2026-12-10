"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "./icons";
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

// All services. Phones and tablets show them all, wrapping two or three to a row. On
// desktop they keep the five-across card size in one row that slides sideways, with
// arrows (shown only when there's more to see). Each card ends in a full-width button;
// it lifts and fills with the light purple-to-pink gradient on hover or keyboard focus.
export default function ServicesGrid() {
    const listRef = useRef<HTMLUListElement>(null);
    const [edges, setEdges] = useState({ start: true, end: true });

    // Which ends the row is scrolled to, so an arrow with nothing past it is disabled
    function measure() {
        const list = listRef.current;
        if (!list) return;
        setEdges({ start: list.scrollLeft <= 1, end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 1 });
    }

    // Also when the width changes (e.g. into or out of the desktop layout)
    useEffect(() => {
        const list = listRef.current;
        if (!list) return;
        const observer = new ResizeObserver(measure);
        observer.observe(list);
        return () => observer.disconnect();
    }, []);

    // One card along, card width plus the gap
    function slide(direction: 1 | -1) {
        const list = listRef.current;
        const card = list?.firstElementChild as HTMLElement | null;
        if (!list || !card) return;
        const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
        list.scrollBy({ left: direction * (card.offsetWidth + gap), behavior: "smooth" });
    }

    return (
        <div className={styles.serviceSlider}>
            <ul ref={listRef} className={styles.serviceGrid} onScroll={measure}>
                {services.map((service) => (
                    <li key={service.title} className={styles.serviceCard}>
                        <div className={styles.serviceImage}>
                            <Image src={service.image} alt="" fill loading="eager" sizes="(min-width: 960px) 200px, (min-width: 640px) 30vw, 45vw"/>
                        </div>
                        <h3>{service.title}</h3>
                        <p>{service.text}</p>
                        <Link href={service.href} className={styles.serviceButton} aria-label={`Book ${service.title}`}>
                            Book
                            <ArrowRight size={14}/>
                        </Link>
                    </li>
                ))}
            </ul>
            {!(edges.start && edges.end) && (
                <div className={styles.serviceArrows}>
                    <button type="button" className={styles.circleButtonOutline} aria-label="Previous services" disabled={edges.start} onClick={() => slide(-1)}>
                        <ArrowLeft size={12}/>
                    </button>
                    <button type="button" className={styles.circleButton} aria-label="More services" disabled={edges.end} onClick={() => slide(1)}>
                        <ArrowRight size={12}/>
                    </button>
                </div>
            )}
        </div>
    );
}
