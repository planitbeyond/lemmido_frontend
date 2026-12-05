// The countries we collect payments from, and what they pay in (the backend's
// packages/shared/src/currency.ts, which does the converting)
export const COUNTRIES = [
    { code: "IN", name: "India", currency: "INR" },
    { code: "GB", name: "United Kingdom", currency: "GBP" },
    { code: "US", name: "United States", currency: "USD" },
    { code: "CA", name: "Canada", currency: "CAD" },
    { code: "IE", name: "Ireland", currency: "EUR" },
] as const;

export type Country = (typeof COUNTRIES)[number]["code"];

const CANADA =
    /^America\/(Toronto|Montreal|Vancouver|Edmonton|Calgary|Winnipeg|Halifax|St_Johns|Regina|Swift_Current|Moncton|Glace_Bay|Goose_Bay|Thunder_Bay|Nipigon|Rainy_River|Atikokan|Coral_Harbour|Blanc-Sablon|Whitehorse|Dawson|Dawson_Creek|Fort_Nelson|Creston|Yellowknife|Inuvik|Iqaluit|Pangnirtung|Rankin_Inlet|Resolute|Cambridge_Bay)$/;
const UNITED_STATES =
    /^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Nome|Yakutat|Metlakatla|Adak|Menominee|Indianapolis|Louisville|(Indiana|Kentucky|North_Dakota)\/.+)|Pacific\/Honolulu)$/;

// Where the customer is, from their device's time zone. India when
// it's none of our countries; they can change it next to the price.
export function guessCountry(): Country {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone === "Europe/London") return "GB";
    if (zone === "Europe/Dublin") return "IE";
    if (CANADA.test(zone)) return "CA";
    if (UNITED_STATES.test(zone)) return "US";
    return "IN";
}

// An amount in minor units (paise, pence, cents) as money: ₹1,945, £16.11, CA$29.80
export function formatMoney(amount: number, currency: string) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" }).format(amount / 100);
}

// What's charged: rounded up to end in .49 or .99, except in INR (the backend's roundCharge)
export function roundCharge(amount: number, currency: string) {
    if (currency === "INR" || amount === 0) return amount;
    return Math.ceil((amount + 1) / 50) * 50 - 1;
}
