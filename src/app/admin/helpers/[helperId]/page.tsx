import { Suspense } from "react";
import { EditHelper } from "../../../../components/admin/admin-helpers";
import { requireAdmin } from "../../../../lib/require-admin";
import { timelineOrigin, type AdminQuery } from "../../../../lib/admin-navigation";

export const metadata = { title: "Helper · Lemmido Admin" };

type Props = {
    params: Promise<{ helperId: string }>;
    searchParams: Promise<AdminQuery>;
};

// The helper id is only known per request, so it's read inside Suspense (Cache Components)
export default function EditHelperPage({ params, searchParams }: Props) {
    return (
        <main>
            <Suspense fallback={<p style={{ padding: 24, color: "#777" }}>Checking your access…</p>}>
                <Content params={params} searchParams={searchParams}/>
            </Suspense>
        </main>
    );
}

// Checks for an admin before anything is shown. ?invited=1: just added, so say the invite went out.
async function Content({ params, searchParams }: Props) {
    const admin = await requireAdmin();
    const [{ helperId }, query] = await Promise.all([params, searchParams]);
    const id = decodeURIComponent(helperId);
    const timeline = timelineOrigin({ ...query, helperId: id });
    return <EditHelper key={id} adminName={admin.name || admin.email} helperId={id} invited={query.invited === "1"} timeline={timeline}/>;
}
