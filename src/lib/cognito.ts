import { createHmac } from "node:crypto";
import { auth } from "./auth";
import { PORTAL_ROLE, type Portal } from "./roles";

// Cognito's user pool API, called directly from our server routes (/api/login,
// /api/signup…). These calls need no AWS credentials, only the app client, whose
// secret stays on the server.

export type CognitoError = { __type?: string; message?: string };

// The exception name without its namespace, e.g. "NotAuthorizedException"
export function errorName(error: CognitoError) {
    return error.__type?.split("#").pop() ?? "";
}

// Cognito asks for this on every call when the app client has a secret
function secretHash(username: string) {
    return createHmac("sha256", process.env.COGNITO_CLIENT_SECRET!)
        .update(username + process.env.COGNITO_CLIENT_ID!)
        .digest("base64");
}

// Adds the client id and (with a client secret) the secret hash for `username`
export function clientFields(username: string) {
    return {
        ClientId: process.env.COGNITO_CLIENT_ID,
        ...(process.env.COGNITO_CLIENT_SECRET ? { SecretHash: secretHash(username) } : {}),
    };
}

// One call to the user pool API, e.g. cognitoCall("SignUp", {...})
export async function cognitoCall<T>(action: string, body: Record<string, unknown>) {
    const res = await fetch(`https://cognito-idp.${process.env.COGNITO_REGION}.amazonaws.com/`, {
        method: "POST",
        headers: {
            "content-type": "application/x-amz-json-1.1",
            "x-amz-target": `AWSCognitoIdentityProviderService.${action}`,
        },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { result: data as T, error: undefined } : { result: undefined, error: data as CognitoError };
}

export type AuthResult = {
    AuthenticationResult?: { IdToken: string; AccessToken: string; RefreshToken?: string };
    ChallengeName?: string;
    // Short-lived, for answering the challenge with RespondToAuthChallenge
    Session?: string;
    ChallengeParameters?: Record<string, string>;
};

// Username + password sign-in. Uses the choice-based flow (USER_AUTH, as the hosted
// login does) with password as the preferred factor: our app client allows that one,
// not USER_PASSWORD_AUTH. InitiateAuth takes the secret hash inside AuthParameters.
export async function passwordSignIn(username: string, password: string) {
    const { SecretHash, ...client } = clientFields(username);
    return cognitoCall<AuthResult>("InitiateAuth", {
        AuthFlow: "USER_AUTH",
        ...client,
        AuthParameters: {
            USERNAME: username,
            PREFERRED_CHALLENGE: "PASSWORD",
            PASSWORD: password,
            ...(SecretHash ? { SECRET_HASH: SecretHash } : {}),
        },
    });
}

// Starts the better-auth session from Cognito's tokens, as the hosted sign-in does:
// verifies the ID token against Cognito's keys, finds or creates the user, and returns
// a response that sets the session cookie. Or a JSON error response to show.
export async function sessionResponse(request: Request, tokens: NonNullable<AuthResult["AuthenticationResult"]>) {
    try {
        const res = await auth.api.signInSocial({
            body: {
                provider: "cognito",
                idToken: { token: tokens.IdToken, accessToken: tokens.AccessToken, refreshToken: tokens.RefreshToken },
            },
            headers: request.headers,
            asResponse: true,
        });
        if (res.ok) return res;
        const failure = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
        console.error("[cognito] better-auth refused the ID token:", res.status, failure.code, failure.message);
        // users.email is required
        const message = failure.code === "USER_EMAIL_NOT_FOUND"
            ? "Your account has no email address yet. Please contact us to add one."
            : "Couldn't log you in right now. Please try again later.";
        return Response.json({ error: message }, { status: res.status });
    } catch (error) {
        console.error("[cognito] Couldn't start a session from the ID token:", error);
        return Response.json({ error: "Couldn't log you in right now. Please try again later." }, { status: 500 });
    }
}

// A JSON error response for a Cognito error: the known ones get a message for the
// customer, anything else (usually setup, e.g. a flow not enabled) is logged
export function errorResponse(where: string, error: CognitoError, known: Record<string, { status: number; message?: string }>) {
    const match = known[errorName(error)];
    if (match) return Response.json({ error: match.message ?? error.message ?? "Something went wrong." }, { status: match.status });
    console.error(`[${where}] Cognito failed:`, error.__type, error.message);
    return Response.json({ error: "Something went wrong on our side. Please try again later." }, { status: 502 });
}

export const TOO_MANY = { status: 429, message: "Too many attempts. Please wait a moment and try again." };

// Sets a new password for someone Cognito sent a temporary one (helpers an admin
// added). `username` must be their real username, from the challenge's USER_ID_FOR_SRP.
export async function setNewPassword(username: string, session: string, newPassword: string) {
    const { SecretHash, ...client } = clientFields(username);
    return cognitoCall<AuthResult>("RespondToAuthChallenge", {
        ChallengeName: "NEW_PASSWORD_REQUIRED",
        ...client,
        Session: session,
        ChallengeResponses: {
            USERNAME: username,
            NEW_PASSWORD: newPassword,
            ...(SecretHash ? { SECRET_HASH: SecretHash } : {}),
        },
    });
}

const NO_ACCESS: Record<Portal, string> = {
    admin: "This account doesn't have admin access.",
    helper: "This account isn't a helper account.",
};

// For the staff logins: passes the signed-in response through when the user may use
// `portal`, else ends the session it just started and answers 403 without the cookie
export async function portalOnly(res: Response, portal: Portal) {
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
