import { clientFields, cognitoCall, errorResponse, TOO_MANY } from "../../../../lib/cognito";

// POST /api/signup/confirm  { username, code }  (username: the one /api/signup generated)
// Confirms a new Cognito account with the code it emailed.
// → 200 {}, or 4xx { error } with a message to show. The form then logs in.

const KNOWN_ERRORS = {
    CodeMismatchException: { status: 400, message: "That code isn't right. Please check the email and try again." },
    ExpiredCodeException: { status: 400, message: "That code has expired. Please send a new one." },
    // Already confirmed (e.g. a second click): nothing left to do but log in
    NotAuthorizedException: { status: 409, message: "This account is already confirmed. Please log in." },
    // Another Cognito login already has this email (made before it was checked here)
    AliasExistsException: { status: 409, message: "An account with that email already exists. Please log in instead." },
    UserNotFoundException: { status: 404, message: "We couldn't find that account. Please sign up again." },
    TooManyFailedAttemptsException: TOO_MANY,
    TooManyRequestsException: TOO_MANY,
    LimitExceededException: TOO_MANY,
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const code = typeof body?.code === "string" ? body.code.replace(/\s/g, "") : "";
    if (!username) return Response.json({ error: "Missing username." }, { status: 400 });
    if (!code) return Response.json({ error: "Enter the code from the email." }, { status: 400 });

    const { error } = await cognitoCall("ConfirmSignUp", {
        ...clientFields(username),
        Username: username,
        ConfirmationCode: code,
    });
    if (error) return errorResponse("signup-confirm", error, KNOWN_ERRORS);
    return Response.json({});
}
