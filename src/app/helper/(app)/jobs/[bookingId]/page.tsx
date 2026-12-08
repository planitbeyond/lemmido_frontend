import { Suspense } from "react";
import HelperJob from "../../../../../components/staff/helper-job";

export const metadata = { title: "Job · Lemmido" };

// The booking id is only known per request, so it's read inside Suspense (Cache Components)
export default function HelperJobPage({ params }: { params: Promise<{ bookingId: string }> }) {
    return (
        <Suspense>
            {params.then(({ bookingId }) => <HelperJob bookingId={decodeURIComponent(bookingId)}/>)}
        </Suspense>
    );
}
