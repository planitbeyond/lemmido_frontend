// What each service includes, shown in the booking form's "About this service" card.
export type IncludedService = "driver" | "airport_transfer" | "companion" | "guided_tour" | "hospital_visit" | "property";

export const SERVICE_INCLUDED: Record<IncludedService, string[]> = {
    driver: [
        "Verified, experienced drivers",
        "Your car or ours",
        "Hourly or multi-day trips",
        "Live trip tracking",
    ],
    airport_transfer: [
        "On-time airport pickup or drop",
        "Verified, careful drivers",
        "Your car or ours",
        "Live trip tracking",
    ],
    companion: [
        "Pickup and drop home",
        "By their side throughout",
        "Help with errands",
        "Live updates for you",
    ],
    guided_tour: [
        "A helper on every trip",
        "Pilgrimages and family trips",
        "Travel arranged for you",
        "Updates for family abroad",
    ],
    hospital_visit: [
        "Pickup and drop home",
        "Help with registration and queues",
        "By their side throughout",
        "Updates after the visit",
    ],
    property: [
        "Regular home visits",
        "Photo updates every visit",
        "Repairs reported to you",
        "Verified staff only",
    ],
};
