// The skills a helper can have (lemmido_backend HELPER_SKILLS), as shown on their profile
export const HELPER_SKILLS = [
    { value: "elderly_care", label: "Elderly Care" },
    { value: "driver", label: "Driver" },
    { value: "companion", label: "Companion" },
    { value: "local_guide", label: "Local Guide" },
] as const;

export type HelperSkill = (typeof HELPER_SKILLS)[number]["value"];

export function skillLabel(value: string) {
    return HELPER_SKILLS.find((s) => s.value === value)?.label ?? value;
}
