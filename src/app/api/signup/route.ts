import { clientFields, cognitoCall, errorResponse, TOO_MANY } from "../../../lib/cognito";

// POST /api/signup  { name, username, email, password }
// Creates the Cognito account with the same fields as the hosted sign-up page, plus
// the full name as Cognito's `name` attribute (the app's display name, see lib/auth.ts).
// Cognito then emails a code, confirmed with POST /api/signup/confirm.
// → 200 { confirmed, sentTo } (sentTo is the masked email the code went to),
//   or 4xx { error } with a message to show.

type SignUpResult = {
    UserConfirmed: boolean;
    CodeDeliveryDetails?: { Destination?: string };
};

// The password and email rules live in the user pool, so Cognito's own message
// (e.g. "Password must have uppercase characters") is shown for those
const KNOWN_ERRORS = {
    UsernameExistsException: { status: 409, message: "That username is taken. Please pick another one." },
    InvalidPasswordException: { status: 400 },
    InvalidParameterException: { status: 400 },
    CodeDeliveryFailureException: { status: 502, message: "We couldn't send the confirmation code to that email. Please check it and try again." },
    TooManyRequestsException: TOO_MANY,
    LimitExceededException: TOO_MANY,
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!name) return Response.json({ error: "Enter your full name." }, { status: 400 });
    if (!username) return Response.json({ error: "Enter a username." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    if (!password) return Response.json({ error: "Enter a password." }, { status: 400 });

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
    });
}
