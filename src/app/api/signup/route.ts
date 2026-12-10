import { randomUUID } from "node:crypto";
import { auth } from "../../../lib/auth";
import { clientFields, cognitoCall, errorResponse, passwordSignIn, sessionResponse, TOO_MANY } from "../../../lib/cognito";

// POST /api/signup  { name, email, password }
// Creates the Cognito account with the full name as Cognito's `name` attribute (the
// app's display name, see lib/auth.ts). People sign in with their email (the pool has
// it as a sign-in alias), so nobody picks a username: Cognito still needs one, so a
// random id is made here. It can't look like an email in an email-alias pool.
// Cognito then emails a code, confirmed with POST /api/signup/confirm { username }.
// → 200 { confirmed, sentTo, username } (sentTo is the masked email the code went
//   to; username is the generated one, for confirm and resend), or 4xx { error }.
//
// A helper (added by an admin, so helper-only) signs up with their helper email and
// password to also get a customer account. That's the only way it's added:
// their login is checked with Cognito, customer_account is turned on for that same
// user, and they're signed in. → 200 { linked: true } with the session cookie.

const TAKEN = { error: "An account with that email already exists. Please log in instead." };
const HELPER_LOGIN = {
    error: "This email belongs to a helper account. To add a customer account, use the password of your helper login.",
};

type ExistingUser = { id: string; email: string; role?: string | null; customerAccount?: boolean | null };

type SignUpResult = {
    UserConfirmed: boolean;
    CodeDeliveryDetails?: { Destination?: string };
};

// The password and email rules live in the user pool, so Cognito's own message
// (e.g. "Password must have uppercase characters") is shown for those
const KNOWN_ERRORS = {
    InvalidPasswordException: { status: 400 },
    InvalidParameterException: { status: 400 },
    CodeDeliveryFailureException: { status: 502, message: "We couldn't send the confirmation code to that email. Please check it and try again." },
    TooManyRequestsException: TOO_MANY,
    LimitExceededException: TOO_MANY,
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!name) return Response.json({ error: "Enter your full name." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    if (!password) return Response.json({ error: "Enter a password." }, { status: 400 });

    // An email we already have: only a helper-only account can sign up again (to add
    // a customer account); everyone else logs in
    const ctx = await auth.$context;
    const existing = (await ctx.internalAdapter.findUserByEmail(email.toLowerCase()))?.user as ExistingUser | undefined;
    if (existing) {
        if (existing.role === "employee" && existing.customerAccount === false) {
            return addCustomerAccount(request, existing, email, password);
        }
        return Response.json(TAKEN, { status: 409 });
    }

    // A plain UUID: lib/auth.ts never uses one as a display name
    const username = randomUUID();
    const { result, error } = await cognitoCall<SignUpResult>("SignUp", {
        ...clientFields(username),
        Username: username,
        Password: password,
        UserAttributes: [{ Name: "email", Value: email }, { Name: "name", Value: name }],
    });
    if (error) return errorResponse("signup", error, KNOWN_ERRORS);

    return Response.json({
        confirmed: result.UserConfirmed,
        sentTo: result.CodeDeliveryDetails?.Destination ?? email,
        username,
    });
}

// Turns on the customer account of a helper-only user, once they prove the helper
// login is theirs: their email and password must sign in to that same user
async function addCustomerAccount(request: Request, helper: ExistingUser, email: string, password: string) {
    const { result, error } = await passwordSignIn(email, password);
    if (error) {
        return errorResponse("signup", error, {
            NotAuthorizedException: { status: 401, message: HELPER_LOGIN.error },
            UserNotFoundException: { status: 401, message: HELPER_LOGIN.error },
            TooManyRequestsException: TOO_MANY,
            LimitExceededException: TOO_MANY,
        });
    }
    if (result.ChallengeName === "NEW_PASSWORD_REQUIRED") {
        return Response.json(
            { error: "Log in to the helper portal once to set your password, then sign up here with it." },
            { status: 409 },
        );
    }
    if (!result.AuthenticationResult) return Response.json(HELPER_LOGIN, { status: 401 });

    const res = await sessionResponse(request, result.AuthenticationResult);
    if (!res.ok) return res;
    const data = (await res.clone().json().catch(() => null)) as { token?: string; user?: { id?: string } } | null;
    const ctx = await auth.$context;
    if (data?.user?.id !== helper.id) {
        // A real login, but another account's: don't leave that session behind
        if (data?.token) await ctx.internalAdapter.deleteSession(data.token).catch(() => undefined);
        return Response.json(HELPER_LOGIN, { status: 401 });
    }

    await ctx.internalAdapter.updateUser(helper.id, { customerAccount: true });
    // The session cookie from the sign-in, with our own answer
    const headers = new Headers();
    for (const cookie of res.headers.getSetCookie()) headers.append("set-cookie", cookie);
    return Response.json({ linked: true }, { headers });
}
