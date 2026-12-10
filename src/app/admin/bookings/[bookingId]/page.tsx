import { Suspense } from "react";
import AdminBooking from "../../../../components/admin/admin-booking";
import { requireAdmin } from "../../../../lib/require-admin";

export const metadata = { title: "Admin booking · Lemmido" };

// The booking id is only known per request, so it's read inside Suspense (Cache Components)
export default function AdminBookingPage({ params }: { params: Promise<{ bookingId: string }> }) {
    return (
        <main>
            <Suspense fallback={<p style={{ padding: 24, color: "#777" }}>Checking your access…</p>}>
                <Content params={params} />
            </Suspense>
        </main>
    );
}

// Checks for an admin before anything is shown
async function Content({ params }: { params: Promise<{ bookingId: string }> }) {
    const admin = await requireAdmin();
    const { bookingId } = await params;
    return <AdminBooking key={bookingId} bookingId={bookingId} adminName={admin.name || admin.email} />;
}
