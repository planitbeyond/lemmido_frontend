import { Suspense } from "react";
import AdminBooking from "../../../../components/admin/admin-booking";
import { getBookingOrigin, timelineOrigin, type AdminQuery } from "../../../../lib/admin-navigation";
import { requireAdmin } from "../../../../lib/require-admin";

export const metadata = { title: "Admin booking · Lemmido" };

type Props = {
    params: Promise<{ bookingId: string }>;
    searchParams: Promise<AdminQuery>;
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
    const [{ bookingId }, query] = await Promise.all([params, searchParams]);
    const origin = query.from === "helper" ? timelineOrigin(query) : getBookingOrigin(query.from);
    return <AdminBooking key={bookingId} bookingId={bookingId} from={origin} adminName={admin.name || admin.email} />;
}
