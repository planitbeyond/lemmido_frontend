import { Suspense } from "react";
import AdminBooking from "../../../../../components/staff/admin-booking";

export const metadata = { title: "Booking · Lemmido Admin" };

// The booking id is only known per request, so it's read inside Suspense (Cache Components)
export default function AdminBookingPage({ params }: { params: Promise<{ bookingId: string }> }) {
    return (
        <Suspense>
            {params.then(({ bookingId }) => <AdminBooking bookingId={decodeURIComponent(bookingId)}/>)}
        </Suspense>
    );
}
