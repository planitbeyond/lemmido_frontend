// What each service includes, shown on the landing page's service cards and in the
// booking form's "About this service" card.
export type IncludedService = "driver" | "airport_transfer" | "companion" | "guided_tour" | "hospital_visit" | "property";

export const SERVICE_INCLUDED: Record<IncludedService, string[]> = {
    driver: [
        "Verified, experienced drivers you can trust",
        "Drive your own car, or ride in ours",
        "Book by the hour or for several days",
        "Follow every trip live, from anywhere",
    ],
    airport_transfer: [
        "On-time pickup or drop-off at the airport",
        "Careful, verified drivers",
        "Your own car or a Lemmido vehicle",
        "Track the journey live, wherever you are",
    ],
    companion: [
        "Picked up from home and dropped back safely",
        "A friendly face by their side throughout",
        "Help with shopping, banking and errands",
        "Live updates sent straight to you",
    ],
    guided_tour: [
        "A dedicated helper with you on every trip",
        "Pilgrimages and family getaways",
        "Travel plans arranged for you",
        "Regular updates for family abroad",
    ],
    hospital_visit: [
        "Picked up from home and dropped back safely",
        "Help with registration and hospital queues",
        "Someone by their side through every step",
        "Updates shared with you after the visit",
    ],
    property: [
        "Regular visits to check on your home",
        "Photo updates after every visit",
        "Repairs and issues flagged early",
        "Checked by verified Lemmido staff only",
    ],
};
