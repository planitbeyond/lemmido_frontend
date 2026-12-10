import { Suspense } from "react";
import { AdminHelpers } from "../../../components/admin/admin-helpers";
import { requireAdmin } from "../../../lib/require-admin";

export const metadata = { title: "Helpers · Lemmido Admin" };

export default function AdminHelpersPage() {
    return (
        <main>
            <Suspense fallback={<p style={{ padding: 24, color: "#777" }}>Checking your access…</p>}>
                <Content/>
            </Suspense>
        </main>
    );
}

// Checks for an admin before anything is shown
async function Content() {
    const admin = await requireAdmin();
    return <AdminHelpers adminName={admin.name || admin.email}/>;
}
