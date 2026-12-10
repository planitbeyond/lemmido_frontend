import { Suspense } from "react";
import { NewHelper } from "../../../../components/admin/admin-helpers";
import { requireAdmin } from "../../../../lib/require-admin";

export const metadata = { title: "Add helper · Lemmido Admin" };

export default function NewHelperPage() {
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
    return <NewHelper adminName={admin.name || admin.email}/>;
}
