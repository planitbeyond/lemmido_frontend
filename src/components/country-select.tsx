"use client";

import { COUNTRIES, type Country } from "../lib/currency";
import { useCountry } from "../lib/use-country";
import styles from "./ride-form/booking-wizard.module.css";

// Where the customer pays from, which sets the currency prices are shown in
export default function CountrySelect({ disabled }: { disabled: boolean }) {
    const [country, setCountry] = useCountry();
    return (
        <label className={styles.field} style={{ flex: "none" }}>
            Paying from
            <select className={styles.select} value={country} onChange={(e) => setCountry(e.target.value as Country)} disabled={disabled}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>)}
            </select>
        </label>
    );
}
