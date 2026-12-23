import type { Portal } from "@bubblychinese/contracts";
import { vi } from "vitest";
import { SimulatedCalendar } from "./calendarGoogle";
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

export const signInWithGoogle = async (f: Fixture, portal: Portal, person: GooglePerson) =>
  finishGoogle(f, portal, person, await startGoogle(f, portal));
