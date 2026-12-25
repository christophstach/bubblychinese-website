import {
  CallbackQuerySchema,
  NavigationGroup,
  type CalendarStatus,
  type Me,
} from "@bubblychinese/contracts";
import { Result, Schema } from "effect";
import { requireAdmin } from "../directory";
import { Failure } from "../failure";
import type { ApiEnv } from "../index";
import { digest } from "../limits";
import { commitChange } from "../operations";
import { report } from "../report";
import { randomToken, seal, unseal } from "../secrets";
import { currentSession } from "../session";
import {
  accessWith,
  calendarClient,
  CalendarError,
  ownedCalendars,
  redeemCode,
  SCOPES,
  type Calendar,
} from "./google";

const STATE_MS = 10 * 60_000;
// Ties the sealed token to its place in the database.
const TOKEN_CONTEXT = "calendar";
const redirectUri = (env: ApiEnv) =>
  env.ORIGINS.admin + NavigationGroup.endpoints.calendarReturn.path;

interface Connection {
  account: string;
  calendarId: string | null;
  calendarName: string | null;
  sealed: string;
  state: "connected" | "disconnected";
}
const stored = (env: ApiEnv) =>
  env.DB.prepare(
    `SELECT google_account AS account,calendar_id AS calendarId,calendar_name AS calendarName,
       sealed_token AS sealed,state FROM calendar_connection WHERE id=1`,
  ).first<Connection>();

// Lessons ahead have events in the chosen calendar, and open jobs still write to it, so it can't
// change under them. Uses ?1 as now.
const NOTHING_DEPENDS = `NOT EXISTS (
    SELECT 1 FROM lessons WHERE state IN ('holding','booked') AND ends_at>?1
  ) AND NOT EXISTS (SELECT 1 FROM calendar_jobs WHERE state IN ('queued','unclear'))`;

// Asks Google for access and notices when the connection has ended.
async function access(env: ApiEnv, sealed: string): Promise<string> {
  try {
    const token = await unseal(env.CALENDAR_SECRET, TOKEN_CONTEXT, sealed).catch(() => {
      throw new CalendarError("disconnected", "sealed_with_another_secret");
    });
    return await accessWith(env, token);
  } catch (error) {
    // Only this token has ended. Ines may have connected again in the meantime.
    if (error instanceof CalendarError && error.kind === "disconnected")
      await env.DB.prepare(
        "UPDATE calendar_connection SET state='disconnected' WHERE id=1 AND sealed_token=?",
      )
        .bind(sealed)
        .run();
    throw error;
  }
}

// Null when nothing is connected: never connected, no calendar chosen, or ended by Google.
export async function openCalendar(env: ApiEnv): Promise<Calendar | null> {
  const connection = await stored(env);
  if (connection?.state !== "connected" || connection.calendarId === null) return null;
  return calendarClient(connection.calendarId, () => access(env, connection.sealed));
}

const shown = (
  { state, account, calendarId, calendarName }: Connection,
  calendars: CalendarStatus["calendars"],
): CalendarStatus => ({ state, account, calendarId, calendarName, calendars });

export async function calendarStatus(env: ApiEnv, actor: Me): Promise<CalendarStatus> {
  requireAdmin(actor);
  const connection = await stored(env);
  if (!connection)
    return { state: "none", account: null, calendarId: null, calendarName: null, calendars: null };
  if (connection.state === "disconnected") return shown(connection, null);
  try {
    const { calendars } = await ownedCalendars(await access(env, connection.sealed));
    return shown(connection, calendars);
  } catch (error) {
    if (!(error instanceof CalendarError)) throw error;
    if (error.kind === "disconnected") return shown({ ...connection, state: "disconnected" }, null);
    report("calendar list", error);
    return shown(connection, null);
  }
}

export async function chooseCalendar(
  env: ApiEnv,
  actor: Me,
  calendarId: string,
): Promise<CalendarStatus> {
  requireAdmin(actor);
  const connection = await stored(env);
  if (!connection) throw new Failure("NotFound");
  const { calendars } = await ownedCalendars(await access(env, connection.sealed));
  const choice = calendars.find(({ id }) => id === calendarId);
  if (!choice) throw new Failure("Validation");
  await commitChange(env.DB, {
    actor,
    action: "calendar.choose",
    target: "calendar",
    key: crypto.randomUUID(),
    input: { calendarId },
    reason: "Chosen by the administrator",
    now: env.now(),
    writes: [
      // Changes nothing, and so fails, if something depends on the old one or the account changed.
      env.DB.prepare(
        `UPDATE calendar_connection SET calendar_id=?2,calendar_name=?3,
           checked_at=iif(calendar_id=?2,checked_at,NULL),
           watch_since=iif(calendar_id=?2,watch_since,NULL),
           watch_page=iif(calendar_id=?2,watch_page,NULL)
         WHERE id=1 AND google_account=?4
           AND (calendar_id IS NULL OR calendar_id=?2 OR (${NOTHING_DEPENDS}))`,
      ).bind(env.now(), choice.id, choice.name, connection.account),
    ],
  });
  return shown({ ...connection, calendarId: choice.id, calendarName: choice.name }, calendars);
}

// Only this session can use the state, once and within ten minutes.
export async function startConnection(request: Request, env: ApiEnv): Promise<{ url: string }> {
  const { me, sessionId } = await currentSession(request, env, "admin");
  requireAdmin(me);
  const state = randomToken();
  const now = env.now();
  await env.DB.prepare(
    `INSERT INTO verification (id,identifier,value,expires_at,created_at,updated_at)
     VALUES (?1,?2,?3,?4,?5,?5)`,
  )
    .bind(crypto.randomUUID(), await stateKey(state), sessionId, now + STATE_MS, now)
    .run();
  const query = new URLSearchParams({
    client_id: env.CALENDAR_CLIENT_ID,
    redirect_uri: redirectUri(env),
    response_type: "code",
    scope: SCOPES.join(" "),
    // Google sends a lasting token only with both of these.
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return { url: "https://accounts.google.com/o/oauth2/v2/auth?" + String(query) };
}

const stateKey = async (state: string) => "calendar:" + (await digest(state));

async function useState(env: ApiEnv, state: string, sessionId: string): Promise<boolean> {
  const used = await env.DB.prepare(
    "DELETE FROM verification WHERE identifier=? AND value=? AND expires_at>? RETURNING id",
  )
    .bind(await stateKey(state), sessionId, env.now())
    .first();
  return used !== null;
}

async function save(env: ApiEnv, actor: Me, account: string, token: string): Promise<void> {
  await commitChange(env.DB, {
    actor,
    action: "calendar.connect",
    target: "calendar",
    key: crypto.randomUUID(),
    input: { account },
    reason: "Connected by the administrator",
    now: env.now(),
    writes: [
      // The same account keeps its calendar. Another one replaces it only if nothing depends on it.
      env.DB.prepare(
        `INSERT INTO calendar_connection (id,google_account,sealed_token,state)
         VALUES (1,?2,?3,'connected')
         ON CONFLICT(id) DO UPDATE SET google_account=?2,sealed_token=?3,state='connected',
           calendar_id=iif(google_account=?2,calendar_id,NULL),
           calendar_name=iif(google_account=?2,calendar_name,NULL),
           checked_at=iif(google_account=?2,checked_at,NULL),
           watch_since=iif(google_account=?2,watch_since,NULL),
           watch_page=iif(google_account=?2,watch_page,NULL)
         WHERE google_account=?2 OR (${NOTHING_DEPENDS})`,
      ).bind(env.now(), account, await seal(env.CALENDAR_SECRET, TOKEN_CONTEXT, token)),
    ],
  });
}

type Problem = "calendar_cancelled" | "calendar_scopes" | "calendar_in_use" | "calendar_failed";

const decodeCallbackQuery = Schema.decodeUnknownResult(CallbackQuerySchema);

async function finish(request: Request, env: ApiEnv): Promise<Problem | null> {
  const { me, sessionId } = await currentSession(request, env, "admin");
  requireAdmin(me);
  const decoded = decodeCallbackQuery(Object.fromEntries(new URL(request.url).searchParams));
  if (Result.isFailure(decoded)) return "calendar_failed";
  const { state, error, code } = decoded.success;
  if (state === undefined || !(await useState(env, state, sessionId))) return "calendar_failed";
  if (error === "access_denied") return "calendar_cancelled";
  if (code === undefined) return "calendar_failed";
  const { accessToken, refreshToken, scopes } = await redeemCode(env, code, redirectUri(env));
  // On Google's page Ines can leave out single permissions.
  if (!SCOPES.every((scope) => scopes.includes(scope))) return "calendar_scopes";
  if (refreshToken === null) return "calendar_failed";
  const { account } = await ownedCalendars(accessToken);
  await save(env, me, account, refreshToken);
  return null;
}

// Google sends the browser here. It always goes on to the page with the calendar panel, which
// asks for a new sign-in if the session is over.
export async function finishConnection(request: Request, env: ApiEnv): Promise<Response> {
  const problem = await finish(request, env).catch((error: unknown): Problem => {
    if (error instanceof Failure)
      return error.tag === "Conflict" ? "calendar_in_use" : "calendar_failed";
    report("return from Google Calendar", error);
    return "calendar_failed";
  });
  const location = env.ORIGINS.admin + "/hours" + (problem === null ? "" : "?error=" + problem);
  return new Response(null, { status: 302, headers: { location } });
}
