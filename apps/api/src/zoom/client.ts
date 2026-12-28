import type { LessonKind, ZoomCredentials } from "@bubblychinese/contracts";
import { Result } from "effect";
import { TITLES } from "../calendar/events";
import { decodeApiError, decodeMeeting, decodeToken, decodeTokenError } from "./payload";

// The same three kinds as CalendarError.
// refused: Zoom said no, so nothing was created or deleted.
// unclear: nobody knows whether it happened, or Zoom wants us to try again later.
// disconnected: Ines has to link her account again.
type ZoomProblem = "refused" | "unclear" | "disconnected";
export class ZoomError extends Error {
  override readonly name = "ZoomError";
  readonly kind: ZoomProblem;
  // Which case it is. Zoom's own words stay out, because they can repeat account data.
  readonly code: string;
  constructor(kind: ZoomProblem, code: string) {
    super("Zoom: " + kind);
    this.kind = kind;
    this.code = code;
  }
}

export interface Room {
  meetingId: number;
  joinUrl: string;
}
export interface Zoom {
  // Asks for access if there is none yet. If this fails, no room was touched.
  authorize(): Promise<void>;
  create(kind: LessonKind): Promise<Room>;
  // Counts as done if there is no such room any more.
  remove(meetingId: number): Promise<void>;
}

export const SCOPES = {
  create: "meeting:write:meeting:admin",
  remove: "meeting:delete:meeting:admin",
} as const;
export const LACKS_CREATE = "lacks_create_scope";
export const LACKS_REMOVE = "lacks_remove_scope";

const TOKENS = "https://zoom.us/oauth/token";
const API = "https://api.zoom.us/v2";
const REQUEST_MS = 8000;
// Zoom's code for a token without the permission that a request needs.
const LACKS_SCOPE = 4711;
// A recurring meeting without a fixed time. It serves a whole series and doesn't expire after a date.
const NO_FIXED_TIME = 3;

interface Answer {
  status: number;
  // Null if it can't be read.
  body: unknown;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function ask(url: string, init: RequestInit): Promise<Answer> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_MS) });
    return { status: response.status, body: parse(await response.text()) };
  } catch {
    throw new ZoomError("unclear", "no_answer");
  }
}

const succeeded = ({ status }: Answer) => status >= 200 && status < 300;

function problem({ status, body }: Answer, lacking: string): ZoomError {
  const decoded = decodeApiError(body);
  if (status < 500 && Result.isSuccess(decoded) && decoded.success.code === LACKS_SCOPE)
    return new ZoomError("disconnected", lacking);
  const later = status < 400 || status >= 500 || [401, 408, 429].includes(status);
  return new ZoomError(later ? "unclear" : "refused", "http_" + status);
}

// Lasts for an hour. A new one doesn't end the ones before.
export async function accessWith({
  accountId,
  clientId,
  clientSecret,
}: ZoomCredentials): Promise<string> {
  const basic = new TextEncoder().encode(clientId + ":" + clientSecret);
  const answer = await ask(TOKENS, {
    method: "POST",
    headers: { authorization: "Basic " + btoa(String.fromCodePoint(...basic)) },
    body: new URLSearchParams({ grant_type: "account_credentials", account_id: accountId }),
  });
  // Nothing in the request changes, so a refusal is always about the three values or the app.
  if ([400, 401].includes(answer.status) && Result.isSuccess(decodeTokenError(answer.body)))
    throw new ZoomError("disconnected", "credentials");
  const decoded = decodeToken(answer.body);
  if (!succeeded(answer) || Result.isFailure(decoded))
    throw new ZoomError("unclear", "token_" + answer.status);
  const scopes = decoded.success.scope?.split(" ");
  if (scopes && !scopes.includes(SCOPES.create)) throw new ZoomError("disconnected", LACKS_CREATE);
  if (scopes && !scopes.includes(SCOPES.remove)) throw new ZoomError("disconnected", LACKS_REMOVE);
  return decoded.success.access_token;
}

const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
// Ten characters at most, with one of each kind, because an account can ask for all of them.
function passcode(): string {
  const all = LOWER + UPPER + DIGITS;
  const from = [LOWER, UPPER, DIGITS, "-", all, all, all, all, all, all];
  const random = crypto.getRandomValues(new Uint32Array(from.length));
  return from.map((letters, index) => letters[(random[index] ?? 0) % letters.length]).join("");
}

// The token is asked for with the first call and then kept.
export function zoomClient(access: () => Promise<string>): Zoom {
  let token: Promise<string> | undefined;
  const authorized = async () => {
    token ??= access();
    try {
      return await token;
    } catch (error) {
      token = undefined;
      throw error;
    }
  };
  const call = async (method: string, path: string, body?: object) =>
    ask(API + path, {
      method,
      headers: {
        authorization: "Bearer " + (await authorized()),
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  return {
    authorize: async () => {
      await authorized();
    },
    create: async (kind) => {
      const answer = await call("POST", "/users/me/meetings", {
        // Names nobody.
        topic: TITLES[kind],
        type: NO_FIXED_TIME,
        password: passcode(),
        settings: {
          waiting_room: true,
          join_before_host: false,
          // Otherwise the account's setting decides, and every booking could get the same room.
          use_pmi: false,
        },
      });
      if (!succeeded(answer)) throw problem(answer, LACKS_CREATE);
      const decoded = decodeMeeting(answer.body);
      if (Result.isFailure(decoded)) throw new ZoomError("unclear", "meeting_missing");
      return { meetingId: decoded.success.id, joinUrl: decoded.success.join_url };
    },
    remove: async (meetingId) => {
      const answer = await call(
        "DELETE",
        "/meetings/" + meetingId + "?schedule_for_reminder=false&cancel_meeting_reminder=false",
      );
      if (!succeeded(answer) && answer.status !== 404) throw problem(answer, LACKS_REMOVE);
    },
  };
}

// Without the passcode in its link, a student would be asked for one that nobody told them.
export const hasPasscode = ({ joinUrl }: Room): boolean =>
  (new URL(joinUrl).searchParams.get("pwd") ?? "") !== "";
