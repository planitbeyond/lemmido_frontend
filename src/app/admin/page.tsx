import { Suspense } from "react";
import AdminDashboard from "../../components/admin/admin-dashboard";
import { requireAdmin } from "../../lib/require-admin";

export const metadata = { title: "Admin dashboard · Lemmido" };

export default function AdminPage() {
    return (
        <main>
            <Suspense fallback={<p style={{ padding: 24, color: "#777" }}>Checking your access…</p>}>
                <Content />
            </Suspense>
        </main>
    );
}

// Checks for an admin before anything is shown
async function Content() {
    const admin = await requireAdmin();
    return <AdminDashboard adminName={admin.name || admin.email} />;
}
