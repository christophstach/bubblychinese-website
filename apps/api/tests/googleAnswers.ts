// Free of test-runner code, so the browser tests can use it too.
export interface GooglePerson {
  id: string;
  email?: string;
  verified?: boolean;
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

// The simulated authorization code carries the person who "chose" to sign in.
export const codeFor = ({ id, email = id + "@example.test", verified = true }: GooglePerson) =>
  encode({ sub: "google-" + id, email, email_verified: verified, name: "Test " + id });

export function tokensFor(body: string): Response {
  const code = new URLSearchParams(body).get("code") ?? "";
  return Response.json({
    access_token: "google-access-token",
    refresh_token: "google-refresh-token",
    id_token: encode({ alg: "none" }) + "." + code + ".",
    token_type: "Bearer",
    expires_in: 3600,
    scope: "openid email profile",
  });
}

export const callbackPath = (url: string, person: GooglePerson) =>
  "/api/auth/callback/google?" +
  String(
    new URLSearchParams({
      code: codeFor(person),
      state: new URL(url).searchParams.get("state") ?? "",
    }),
  );
