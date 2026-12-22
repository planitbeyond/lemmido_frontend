"use client";

import { useEffect } from "react";

/**
 * Fades and lifts every `[data-reveal]` element into place the first time it
 * scrolls into view. Elements stay hidden only while scripting is enabled (see
 * landing.module.css), so the page still shows everything without JavaScript.
 * Stagger an element with an inline `--reveal-delay`.
 */
export default function ScrollReveal() {
    useEffect(() => {
        const targets = document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])");
        const show = (el: Element) => el.setAttribute("data-revealed", "");

        if (!("IntersectionObserver" in window)) {
            targets.forEach(show);
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    show(entry.target);
                    observer.unobserve(entry.target);
                }
            },
            { rootMargin: "0px 0px -10% 0px", threshold: 0.1 },
        );

        targets.forEach((el) => observer.observe(el));
        return () => observer.disconnect();
    }, []);

    return null;
}
