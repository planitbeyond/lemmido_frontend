import { errorResponse, portalOnly, sessionResponse, setNewPassword, TOO_MANY } from "../../../../lib/cognito";
import type { Portal } from "../../../../lib/roles";

// POST /api/login/new-password  { username, session, newPassword, portal? }
// The second step of signing in with a temporary password (the invite an admin's
// "Add helper" sends): sets their own password, then starts the session exactly as
// /api/login does. → 200 with the session cookie, or 4xx { error } to show.

const KNOWN_ERRORS = {
    // The password rules live in the user pool, so Cognito's own wording is shown
    InvalidPasswordException: { status: 400 },
    // The challenge session lasts a few minutes
    NotAuthorizedException: { status: 401, message: "That took too long. Please log in with your temporary password again." },
    CodeMismatchException: { status: 401, message: "That took too long. Please log in with your temporary password again." },
    ExpiredCodeException: { status: 401, message: "That took too long. Please log in with your temporary password again." },
    InvalidParameterException: { status: 400 },
    TooManyRequestsException: TOO_MANY,
    LimitExceededException: TOO_MANY,
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const session = typeof body?.session === "string" ? body.session : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const portal = body?.portal === "admin" || body?.portal === "helper" ? (body.portal as Portal) : null;
    if (!username || !session) return Response.json({ error: "Please log in with your temporary password again." }, { status: 400 });
    if (!newPassword) return Response.json({ error: "Enter a new password." }, { status: 400 });

    const { result, error } = await setNewPassword(username, session, newPassword);
    if (error) return errorResponse("new-password", error, KNOWN_ERRORS);

    const tokens = result.AuthenticationResult;
    if (!tokens) {
        console.error("[new-password] Cognito asked for another challenge:", result.ChallengeName);
        return Response.json({ error: "Your account needs an extra step this page doesn't support yet. Please contact us." }, { status: 403 });
    }
    const res = await sessionResponse(request, tokens);
    if (!portal || !res.ok) return res;
    return portalOnly(res, portal);
}
