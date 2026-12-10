import { betterAuth } from "better-auth";
import { Pool } from "pg";

// The tables come from lemmido_backend/packages/db (drizzle). Their SQL names are
// "users" and snake_case columns, so map better-auth's names onto them here.
const timestamps = { createdAt: "created_at", updatedAt: "updated_at" };

export const auth = betterAuth({
  database: new Pool({ connectionString: process.env.DATABASE_URL }),
  // send failed sign-ins back home as /?error=<code> so the account menu can explain them
  onAPIError: { errorURL: "/" },
  user: {
    modelName: "users",
    fields: { emailVerified: "email_verified", ...timestamps },
    additionalFields: {
      // E.164; not collected at sign-in, users can't set it themselves
      phoneNumber: { type: "string", required: false, input: false, fieldName: "phone_number" },
      // customer | admin | employee (helper). Set in the database only, never at sign-in:
      // input: false stops users making themselves an admin. The backend checks the role itself on admin routes.
      role: { type: "string", required: false, input: false, defaultValue: "customer", fieldName: "role" },
      // Whether they can book as a customer. Helpers an admin adds start without it and
      // turn it on themselves by signing up with their helper login (/api/signup)
      customerAccount: { type: "boolean", required: false, input: false, defaultValue: true, fieldName: "customer_account" },
      // Set when a staff account is turned off; they can't use the staff portals
      deactivatedAt: { type: "date", required: false, input: false, fieldName: "deactivated_at" },
    },
  },
  session: {
    fields: {
      userId: "user_id",
      expiresAt: "expires_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      ...timestamps,
    },
  },
  account: {
    fields: {
      accountId: "account_id",
      providerId: "provider_id",
      userId: "user_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      idToken: "id_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      ...timestamps,
    },
  },
  verification: {
    fields: { expiresAt: "expires_at", ...timestamps },
  },
  socialProviders: {
    cognito: {
      clientId: process.env.COGNITO_CLIENT_ID!,
      clientSecret: process.env.COGNITO_CLIENT_SECRET!,
      domain: process.env.COGNITO_DOMAIN!,
      region: process.env.COGNITO_REGION!,
      userPoolId: process.env.COGNITO_USER_POOL_ID!,
      // better-auth only reads `name`, `given_name` and `username`, but Cognito's ID
      // token calls the username `cognito:username`, so users without a name
      // attribute were saved with an empty name. Fall back further here.
      mapProfileToUser: (profile) => ({ name: cognitoName(profile) }),
      // Not overridden on later sign-ins: the full name from sign-up is saved on our
      // user, and a token without `name` would put the username back in its place
      overrideUserInfoOnSignIn: false,
    },
  },
});

// The best display name in a Cognito ID token: the name attribute, else first +
// last name, else a real username (not a UUID or a federated "google_123…" id),
// else the part of the email before the @
function cognitoName(profile: Record<string, unknown>): string {
  const str = (key: string) => (typeof profile[key] === "string" ? (profile[key] as string).trim() : "");
  const full = [str("given_name"), str("family_name")].filter(Boolean).join(" ");
  const username = str("cognito:username");
  const realUsername =
    username &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(username) &&
    !/^(google|facebook|signinwithapple|loginwithamazon)_/i.test(username)
      ? username
      : "";
  return str("name") || full || realUsername || str("email").split("@")[0] || "";
}

// better-auth logs mismatches itself, but when the schema check throws anything
// else (bad connection, missing table, introspection failure) it only prints a
// generic line. Re-run the check and print the real error behind it.
auth.$context.then((ctx) =>
  ctx.checkSchema?.()?.catch((error) => {
    if (error?.code === "SCHEMA_MISMATCH") return; // already logged in full
    console.error("[Better Auth] schema check failed:", error);
  }),
);
