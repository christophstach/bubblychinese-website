import type { Portal } from "@bubblychinese/contracts";
import { vi } from "vitest";
import type { Fixture } from "./fixture";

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

// Answers Google's token endpoint. Every other request keeps working.
const realFetch = globalThis.fetch;
vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  return request.url === "https://oauth2.googleapis.com/token"
    ? tokensFor(await request.text())
    : realFetch(input, init);
});

export const cookiesOf = (response: { headers: { getSetCookie: () => string[] } }) =>
  response.headers.getSetCookie().map((cookie) => cookie.split(";", 1).join(""));

export async function googleUrl(response: { json: () => Promise<unknown> }): Promise<string> {
  const body = await response.json();
  if (typeof body === "object" && body !== null && "url" in body && typeof body.url === "string")
    return body.url;
  throw new Error("No Google address in " + JSON.stringify(body));
}

export const callbackPath = (url: string, person: GooglePerson) =>
  "/api/auth/callback/google?" +
  String(
    new URLSearchParams({
      code: codeFor(person),
      state: new URL(url).searchParams.get("state") ?? "",
    }),
  );

export async function startGoogle(f: Fixture, portal: Portal, attempt?: string) {
  const response = await f.request(
    attempt === undefined ? "/api/auth/sign-in/google" : "/api/auth/enroll/google",
    {
      method: "POST",
      // A separate source per start keeps the rate limit out of unrelated tests.
      headers: { cookie: attempt ?? "", "x-academy-source": crypto.randomUUID() },
    },
    portal,
  );
  if (response.status !== 200) throw new Error("Google start answered " + response.status);
  return { cookies: cookiesOf(response), url: await googleUrl(response) };
}

export async function finishGoogle(
  f: Fixture,
  portal: Portal,
  person: GooglePerson,
  trip: { url: string; cookies: string[] },
) {
  const response = await f.request(
    callbackPath(trip.url, person),
    { headers: { cookie: trip.cookies.join("; ") } },
    portal,
  );
  const session = "__Host-" + portal + ".session_token=";
  const setCookie =
    response.headers
      .getSetCookie()
      .find((value) => value.startsWith(session) && !value.startsWith(session + ";")) ?? "";
  return {
    location: response.headers.get("location"),
    cookie: setCookie.split(";", 1).join(""),
    setCookie,
  };
}

export const signInWithGoogle = async (f: Fixture, portal: Portal, person: GooglePerson) =>
  finishGoogle(f, portal, person, await startGoogle(f, portal));
