import {
  CallbackQuerySchema,
  NavigationGroup,
  type CalendarStatus,
  type Me,
} from "@bubblychinese/contracts";
import { and, eq, gt, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { Context, type Effect, Layer, Result, Schema } from "effect";
import { commitChange } from "../batch";
import { openDb, type Db } from "../db";
import { requireAdmin } from "../directory";
import { Failure } from "../failure";
import type { ApiEnv } from "../index";
import { digest } from "../limits";
import { tagOf, reportNow } from "../report";
import { named } from "../runtime";
import { verification } from "../schema/auth";
import { calendarConnection, calendarJobs, lessons } from "../schema/lessons";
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

const stored = (env: ApiEnv) =>
  openDb(env.DB)
    .select({
      account: calendarConnection.googleAccount,
      calendarId: calendarConnection.calendarId,
      calendarName: calendarConnection.calendarName,
      sealed: calendarConnection.sealedToken,
      state: calendarConnection.state,
    })
    .from(calendarConnection)
    .where(eq(calendarConnection.id, 1))
    .get();
type Connection = NonNullable<Awaited<ReturnType<typeof stored>>>;

// Lessons ahead have events in the chosen calendar, and open jobs still write to it, so it can't
// change under them.
const nothingDepends = (db: Db, now: number) =>
  sql`${notExists(
    db
      .select({ id: lessons.id })
      .from(lessons)
      .where(and(inArray(lessons.state, ["holding", "booked"]), gt(lessons.endsAt, now))),
  )} AND ${notExists(
    db
      .select({ id: calendarJobs.id })
      .from(calendarJobs)
      .where(inArray(calendarJobs.state, ["queued", "unclear"])),
  )}`;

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
      await openDb(env.DB)
        .update(calendarConnection)
        .set({ state: "disconnected" })
        .where(and(eq(calendarConnection.id, 1), eq(calendarConnection.sealedToken, sealed)))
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
    reportNow("CalendarConnection.list", tagOf(error));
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
  const db = openDb(env.DB);
  const now = env.now();
  await commitChange(db, {
    actor,
    action: "calendar.choose",
    target: "calendar",
    key: crypto.randomUUID(),
    input: { calendarId },
    reason: "Chosen by the administrator",
    now,
    writes: [
      // Changes nothing, and so fails, if something depends on the old one or the account changed.
      db
        .update(calendarConnection)
        .set({
          calendarId: choice.id,
          calendarName: choice.name,
          checkedAt:
            sql`iif(${calendarConnection.calendarId}=${choice.id}, ${calendarConnection.checkedAt}, NULL)`.mapWith(
              calendarConnection.checkedAt,
            ),
          watchSince:
            sql`iif(${calendarConnection.calendarId}=${choice.id}, ${calendarConnection.watchSince}, NULL)`.mapWith(
              calendarConnection.watchSince,
            ),
          watchPage:
            sql`iif(${calendarConnection.calendarId}=${choice.id}, ${calendarConnection.watchPage}, NULL)`.mapWith(
              calendarConnection.watchPage,
            ),
        })
        .where(
          and(
            eq(calendarConnection.id, 1),
            eq(calendarConnection.googleAccount, connection.account),
            or(
              isNull(calendarConnection.calendarId),
              eq(calendarConnection.calendarId, choice.id),
              nothingDepends(db, now),
            ),
          ),
        ),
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
  const timestamp = new Date(now);
  await openDb(env.DB)
    .insert(verification)
    .values({
      id: crypto.randomUUID(),
      identifier: await stateKey(state),
      value: sessionId,
      expiresAt: new Date(now + STATE_MS),
      createdAt: timestamp,
      updatedAt: timestamp,
    })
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
  const used = await openDb(env.DB)
    .delete(verification)
    .where(
      and(
        eq(verification.identifier, await stateKey(state)),
        eq(verification.value, sessionId),
        gt(verification.expiresAt, new Date(env.now())),
      ),
    )
    .returning({ id: verification.id })
    .get();
  return used !== undefined;
}

async function save(env: ApiEnv, actor: Me, account: string, token: string): Promise<void> {
  const db = openDb(env.DB);
  const now = env.now();
  const sealedToken = await seal(env.CALENDAR_SECRET, TOKEN_CONTEXT, token);
  await commitChange(db, {
    actor,
    action: "calendar.connect",
    target: "calendar",
    key: crypto.randomUUID(),
    input: { account },
    reason: "Connected by the administrator",
    now,
    writes: [
      // The same account keeps its calendar. Another one replaces it only if nothing depends on it.
      db
        .insert(calendarConnection)
        .values({ id: 1, googleAccount: account, sealedToken, state: "connected" })
        .onConflictDoUpdate({
          target: calendarConnection.id,
          set: {
            googleAccount: account,
            sealedToken,
            state: "connected",
            calendarId:
              sql`iif(${calendarConnection.googleAccount}=${account}, ${calendarConnection.calendarId}, NULL)`.mapWith(
                calendarConnection.calendarId,
              ),
            calendarName:
              sql`iif(${calendarConnection.googleAccount}=${account}, ${calendarConnection.calendarName}, NULL)`.mapWith(
                calendarConnection.calendarName,
              ),
            checkedAt:
              sql`iif(${calendarConnection.googleAccount}=${account}, ${calendarConnection.checkedAt}, NULL)`.mapWith(
                calendarConnection.checkedAt,
              ),
            watchSince:
              sql`iif(${calendarConnection.googleAccount}=${account}, ${calendarConnection.watchSince}, NULL)`.mapWith(
                calendarConnection.watchSince,
              ),
            watchPage:
              sql`iif(${calendarConnection.googleAccount}=${account}, ${calendarConnection.watchPage}, NULL)`.mapWith(
                calendarConnection.watchPage,
              ),
          },
          setWhere: sql`${calendarConnection.googleAccount}=${account} OR (${nothingDepends(db, now)})`,
        }),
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
    reportNow("CalendarConnection.returnFromGoogle", tagOf(error));
    return "calendar_failed";
  });
  const location = env.ORIGINS.admin + "/hours" + (problem === null ? "" : "?error=" + problem);
  return new Response(null, { status: 302, headers: { location } });
}

interface CalendarConnectionOperations {
  readonly status: (actor: Me) => Effect.Effect<CalendarStatus, Failure>;
  readonly start: (request: Request) => Effect.Effect<{ url: string }, Failure>;
  readonly choose: (actor: Me, calendarId: string) => Effect.Effect<CalendarStatus, Failure>;
}
export class CalendarConnection extends Context.Service<
  CalendarConnection,
  CalendarConnectionOperations
>()("academy/CalendarConnection") {
  static layer(env: ApiEnv): Layer.Layer<CalendarConnection> {
    return Layer.succeed(CalendarConnection, {
      status: (actor) => named("CalendarConnection.status", () => calendarStatus(env, actor)),
      start: (request) => named("CalendarConnection.start", () => startConnection(request, env)),
      choose: (actor, calendarId) =>
        named("CalendarConnection.choose", () => chooseCalendar(env, actor, calendarId)),
    });
  }
}
