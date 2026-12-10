import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
// Types only, so none of the server code reaches the browser
import type { auth } from "./auth";

// Browser-side auth: sign in, sign out and read the session
// The plugin adds the extra user fields (phoneNumber, role) to the session's type
export const authClient = createAuthClient({
    plugins: [inferAdditionalFields<typeof auth>()],
});
