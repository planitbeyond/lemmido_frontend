import { Suspense } from "react";
import AdminBooking from "../../../../components/admin/admin-booking";
import { getBookingOrigin } from "../../../../lib/admin-navigation";
import { requireAdmin } from "../../../../lib/require-admin";

export const metadata = { title: "Admin booking · Lemmido" };

type Props = {
    params: Promise<{ bookingId: string }>;
    searchParams: Promise<{ from?: string | string[] }>;
};

export default function AdminBookingPage({ params, searchParams }: Props) {
    return (
        <main>
            <Suspense fallback={<p style={{ padding: 24, color: "#777" }}>Checking your access…</p>}>
                <Content params={params} searchParams={searchParams} />
            </Suspense>
        </main>
    );
}

// Checks for an admin before anything is shown
async function Content({ params, searchParams }: Props) {
    const admin = await requireAdmin();
    const [{ bookingId }, { from }] = await Promise.all([params, searchParams]);
    return <AdminBooking key={bookingId} bookingId={bookingId} from={getBookingOrigin(from)} adminName={admin.name || admin.email} />;
}
