import { Suspense } from "react";
import { keepStaffOut } from "../../lib/staff";

// Put on customer-only pages: an admin or helper who opens one is sent to their own
// portal instead, so the staff app never shows the customer view
export default function KeepStaffOut() {
    return (
        <Suspense fallback={null}>
            <Check/>
        </Suspense>
    );
}

async function Check() {
    await keepStaffOut();
    return null;
}
