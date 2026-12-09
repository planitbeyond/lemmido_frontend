import { auth } from "../../../lib/auth";
import { errorResponse, passwordSignIn, sessionResponse, TOO_MANY } from "../../../lib/cognito";
import { PORTAL_ROLE, type Portal } from "../../../lib/roles";

// POST /api/login  { username, password, portal? }
// Signs in with Cognito's own username + password check (USER_AUTH with a password, no hosted
// page), then starts the better-auth session from the ID token Cognito returns,
// exactly as the hosted sign-in does: same user, account and session rows.
// → 200 with the session cookie, or 4xx { error } with a message to show.
//
// The Cognito app client needs ALLOW_USER_AUTH (it has it). The fields match the
// hosted login: a username, or an email when the pool allows email as an alias.
// Either is sent to Cognito as USERNAME, which resolves aliases itself.
//
// With `portal` ("admin" | "helper", from the staff login pages) the account must
// also have that portal's role and not be deactivated. Otherwise the new session is
// deleted straight away and no cookie is sent, so a customer can't sign in there.

// Cognito's own wording on the hosted page
const WRONG_DETAILS = "Incorrect username, email or password.";

const KNOWN_ERRORS = {
    NotAuthorizedException: { status: 401, message: WRONG_DETAILS },
    // Only sent when the pool reveals unknown users; same message, so it doesn't
    UserNotFoundException: { status: 401, message: WRONG_DETAILS },
    UserNotConfirmedException: { status: 403, message: "Your account must be confirmed before you can log in. Please check your email." },
    PasswordResetRequiredException: { status: 403, message: "You need to reset your password before logging in." },
    TooManyRequestsException: TOO_MANY,
    LimitExceededException: TOO_MANY,
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown; portal?: unknown } | null;
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!username) return Response.json({ error: "Enter your username or email." }, { status: 400 });
    if (!password) return Response.json({ error: "Enter your password." }, { status: 400 });
    const portal = body?.portal === "admin" || body?.portal === "helper" ? (body.portal as Portal) : null;

    const { result, error } = await passwordSignIn(username, password);
    if (error) return errorResponse("login", error, KNOWN_ERRORS);

    const tokens = result.AuthenticationResult;
    if (!tokens) {
        // MFA, a forced new password and the like need screens this page doesn't have yet
        console.error("[login] Cognito asked for a challenge this page can't answer:", result.ChallengeName);
        return Response.json({ error: "Your account needs an extra step this page doesn't support yet. Please contact us." }, { status: 403 });
    }
    const res = await sessionResponse(request, tokens);
    if (!portal || !res.ok) return res;
    return checkPortal(res, portal);
}

const NO_ACCESS: Record<Portal, string> = {
    admin: "This account doesn't have admin access.",
    helper: "This account isn't a helper account.",
};

// Passes the signed-in response through when the user may use `portal`, else ends
// the session it just started and answers 403 without the cookie
async function checkPortal(res: Response, portal: Portal) {
    const data = (await res.clone().json().catch(() => null)) as
        | { token?: string; user?: { role?: string | null; deactivatedAt?: string | null } }
        | null;
    if (data?.user?.role === PORTAL_ROLE[portal] && !data.user.deactivatedAt) return res;
    if (data?.token) {
        const ctx = await auth.$context;
        await ctx.internalAdapter.deleteSession(data.token).catch((error) => console.error("[login] Couldn't end the session:", error));
    }
    return Response.json({ error: NO_ACCESS[portal] }, { status: 403 });
}
