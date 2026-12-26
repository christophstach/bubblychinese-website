import type { Portal } from "@bubblychinese/contracts";
import { vi } from "vitest";
import { redeemCode, SCOPES } from "../src/calendar/google";
import { seal } from "../src/secrets";
import { ACCOUNT, CALENDAR_CLIENT, LESSONS, SimulatedCalendar } from "./calendarGoogle";
import type { Fixture } from "./fixture";
import { callbackPath, tokensFor, type GooglePerson } from "./googleAnswers";

export { callbackPath, tokensFor, type GooglePerson } from "./googleAnswers";

// Answers for Google, which no test may reach. Every other request keeps working.
const realFetch = globalThis.fetch;
let calendar: SimulatedCalendar | undefined;
vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const { hostname } = new URL(request.url);
  if (!/(?:^|\.)(?:google|googleapis)\.com$/u.test(hostname)) return realFetch(input, init);
  const { method, url, headers } = request;
  const body = await request.text();
  const authorization = headers.get("authorization");
  const answer = calendar?.answer({ method, url, authorization, body });
  if (answer) return answer;
  if (url === "https://oauth2.googleapis.com/token") return tokensFor(body);
  throw new Error("Nothing simulates " + hostname);
});

// Gives this test a Google Calendar of its own.
export function googleCalendar(now?: () => number): SimulatedCalendar {
  calendar = new SimulatedCalendar(now);
  return calendar;
}

// Connects it without Ines's trip to Google.
export async function connectCalendar(f: Fixture, google: SimulatedCalendar) {
  const redirect = "https://admin.example.test/callback";
  const query = new URLSearchParams({
    client_id: CALENDAR_CLIENT.id,
    redirect_uri: redirect,
    scope: SCOPES.join(" "),
  });
  const code = new URL(google.consent("https://accounts.google.com/?" + String(query)));
  const { refreshToken } = await redeemCode(f.env, code.searchParams.get("code") ?? "", redirect);
  await f.db
    .prepare(
      `INSERT INTO calendar_connection (id,google_account,calendar_id,calendar_name,sealed_token)
       VALUES (1,?1,?2,'Lessons',?3)
       ON CONFLICT(id) DO UPDATE SET sealed_token=?3,state='connected'`,
    )
    .bind(ACCOUNT, LESSONS, await seal(f.env.CALENDAR_SECRET, "calendar", refreshToken ?? ""))
    .run();
  google.requests.length = 0;
}

export const cookiesOf = (response: { headers: { getSetCookie: () => string[] } }) =>
  response.headers.getSetCookie().map((cookie) => cookie.split(";", 1).join(""));

export async function googleUrl(response: { json: () => Promise<unknown> }): Promise<string> {
  const body = await response.json();
  if (typeof body === "object" && body !== null && "url" in body && typeof body.url === "string")
    return body.url;
  throw new Error("No Google address in " + JSON.stringify(body));
}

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

export async function startGoogleWithNext(f: Fixture, portal: Portal, next: string) {
  const response = await f.request(
    "/api/auth/sign-in/google",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // A separate source per start keeps the rate limit out of unrelated tests.
        "x-academy-source": crypto.randomUUID(),
      },
      body: JSON.stringify({ next }),
    },
    portal,
  );
  if (response.status !== 200) throw new Error("Google start answered " + response.status);
  return { cookies: cookiesOf(response), url: await googleUrl(response) };
}

export const signInWithGoogle = async (f: Fixture, portal: Portal, person: GooglePerson) =>
  finishGoogle(f, portal, person, await startGoogle(f, portal));

export const signInWithGoogleNext = async (
  f: Fixture,
  portal: Portal,
  person: GooglePerson,
  next: string,
) => finishGoogle(f, portal, person, await startGoogleWithNext(f, portal, next));
