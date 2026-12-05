"use client";

import { useSyncExternalStore } from "react";
import { COUNTRIES, guessCountry, type Country } from "./currency";

// Where the customer pays from: their device's location until they pick another country,
// which then applies to every form until the tab is closed.
const KEY = "country";
const listeners = new Set<() => void>();
let picked: Country | null = null;

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function current(): Country {
    if (picked) return picked;
    try {
        const saved = sessionStorage.getItem(KEY);
        const country = COUNTRIES.find((c) => c.code === saved);
        if (country) return country.code;
    } catch {
        // Storage can be blocked; the guess still works
    }
    return guessCountry();
}

function pick(country: Country) {
    picked = country;
    try {
        sessionStorage.setItem(KEY, country);
    } catch {
        // Kept for this page only
    }
    listeners.forEach((listener) => listener());
}

export function useCountry() {
    const country = useSyncExternalStore(subscribe, current, () => "IN" as const);
    return [country, pick] as const;
}
