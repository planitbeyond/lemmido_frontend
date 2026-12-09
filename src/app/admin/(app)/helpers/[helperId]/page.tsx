import { Suspense } from "react";
import { EditHelper } from "../../../../../components/staff/admin-helpers";

export const metadata = { title: "Helper · Lemmido Admin" };

type Props = {
    params: Promise<{ helperId: string }>;
    searchParams: Promise<{ invited?: string }>;
};

// The id is only known per request, so it's read inside Suspense (Cache Components)
export default function HelperPage({ params, searchParams }: Props) {
    return (
        <Suspense>
            {Promise.all([params, searchParams]).then(([{ helperId }, { invited }]) => (
                <EditHelper helperId={decodeURIComponent(helperId)} invited={invited === "1"}/>
            ))}
        </Suspense>
    );
}
