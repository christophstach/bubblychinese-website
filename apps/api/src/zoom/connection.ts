import type {
  Me,
  ZoomCredentials,
  ZoomLink,
  ZoomLinkProblem,
  ZoomRooms,
  ZoomStatus,
} from "@bubblychinese/contracts";
import { and, eq } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { commitChange } from "../batch";
import { queueZoomJobs } from "../calendar/jobs";
import { openDb } from "../db";
import { requireAdmin } from "../directory";
import { Failure } from "../failure";
import type { ApiEnv } from "../index";
import { named } from "../runtime";
import { zoomConnection } from "../schema/lessons";
import { seal, unseal } from "../secrets";
import {
  accessWith,
  hasPasscode,
  LACKS_CREATE,
  LACKS_REMOVE,
  zoomClient,
  ZoomError,
  type Zoom,
} from "./client";

// Ties the sealed secret to its place in the database.
const SECRET_CONTEXT = "zoom";

const stored = (env: ApiEnv) =>
  openDb(env.DB)
    .select({
      accountId: zoomConnection.accountId,
      clientId: zoomConnection.clientId,
      sealed: zoomConnection.sealedSecret,
      state: zoomConnection.state,
      rooms: zoomConnection.rooms,
    })
    .from(zoomConnection)
    .where(eq(zoomConnection.id, 1))
    .get();
type Connection = NonNullable<Awaited<ReturnType<typeof stored>>>;

// Runs something that needs the stored access, and notices when Zoom no longer accepts it.
async function noticing<T>(env: ApiEnv, sealed: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    // Only this secret is refused. Ines may have linked her account again in the meantime.
    if (error instanceof ZoomError && error.kind === "disconnected")
      await openDb(env.DB)
        .update(zoomConnection)
        .set({ state: "disconnected" })
        .where(and(eq(zoomConnection.id, 1), eq(zoomConnection.sealedSecret, sealed)))
        .run();
    throw error;
  }
}

function clientFor(env: ApiEnv, { accountId, clientId, sealed }: Connection): Zoom {
  const zoom = zoomClient(async () => {
    const clientSecret = await unseal(env.CALENDAR_SECRET, SECRET_CONTEXT, sealed).catch(() => {
      throw new ZoomError("disconnected", "sealed_with_another_secret");
    });
    return accessWith({ accountId, clientId, clientSecret });
  });
  return {
    authorize: () => noticing(env, sealed, () => zoom.authorize()),
    create: (kind) => noticing(env, sealed, () => zoom.create(kind)),
    remove: (meetingId) => noticing(env, sealed, () => zoom.remove(meetingId)),
  };
}

export interface LinkedZoom {
  rooms: ZoomRooms;
  // Null when no account is linked.
  accountId: string | null;
  // Also null while Zoom refuses the access.
  zoom: Zoom | null;
}
export async function openZoom(env: ApiEnv): Promise<LinkedZoom> {
  const connection = await stored(env);
  if (!connection) return { rooms: "shared", accountId: null, zoom: null };
  const { rooms, accountId, state } = connection;
  return { rooms, accountId, zoom: state === "connected" ? clientFor(env, connection) : null };
}

// Own rooms are chosen, but Zoom refuses the access.
export const isBroken = ({ rooms, zoom }: LinkedZoom): boolean => rooms === "own" && zoom === null;

const NONE: ZoomStatus = { state: "none", accountId: null, rooms: "shared" };
async function readStatus(env: ApiEnv): Promise<ZoomStatus> {
  const connection = await stored(env);
  if (!connection) return NONE;
  const { state, accountId, rooms } = connection;
  return { state, accountId, rooms };
}

export function zoomStatus(env: ApiEnv, actor: Me): Promise<ZoomStatus> {
  requireAdmin(actor);
  return readStatus(env);
}

function problemOf(error: ZoomError): ZoomLinkProblem {
  switch (error.code) {
    case LACKS_CREATE:
      return "create-permission";
    case LACKS_REMOVE:
      return "delete-permission";
    default:
      return error.kind === "disconnected" ? "credentials" : "room";
  }
}

// Does with a test room all that lessons will need. Null if it worked.
async function tryOut(credentials: ZoomCredentials): Promise<ZoomLinkProblem | null> {
  const zoom = zoomClient(() => accessWith(credentials));
  try {
    const room = await zoom.create("lesson");
    await zoom.remove(room.meetingId);
    return hasPasscode(room) ? null : "passcode";
  } catch (error) {
    // Without a clear answer, Ines simply tries again.
    if (!(error instanceof ZoomError) || error.kind === "unclear") throw error;
    return problemOf(error);
  }
}

export async function linkZoom(
  env: ApiEnv,
  actor: Me,
  credentials: ZoomCredentials,
): Promise<ZoomLink> {
  requireAdmin(actor);
  const problem = await tryOut(credentials);
  if (problem !== null) return { problem, zoom: await readStatus(env) };
  const { accountId, clientId, clientSecret } = credentials;
  const sealedSecret = await seal(env.CALENDAR_SECRET, SECRET_CONTEXT, clientSecret);
  const values = { accountId, clientId, sealedSecret, state: "connected" as const };
  const db = openDb(env.DB);
  await commitChange(db, {
    actor,
    action: "zoom.link",
    target: "zoom",
    key: crypto.randomUUID(),
    input: { accountId, clientId },
    reason: "Linked by the administrator",
    now: env.now(),
    writes: [
      // Keeps the choice between a shared link and own rooms.
      db
        .insert(zoomConnection)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: zoomConnection.id, set: values }),
    ],
  });
  return { problem: null, zoom: await readStatus(env) };
}

// Rooms stay in Zoom, so the links of booked lessons keep working. Without the row, new bookings
// use the shared link.
export async function unlinkZoom(env: ApiEnv, actor: Me): Promise<ZoomStatus> {
  requireAdmin(actor);
  if (!(await stored(env))) return NONE;
  const db = openDb(env.DB);
  await commitChange(db, {
    actor,
    action: "zoom.unlink",
    target: "zoom",
    key: crypto.randomUUID(),
    input: null,
    reason: "Unlinked by the administrator",
    now: env.now(),
    writes: [db.delete(zoomConnection).where(eq(zoomConnection.id, 1))],
  });
  return NONE;
}

export async function chooseRooms(env: ApiEnv, actor: Me, rooms: ZoomRooms): Promise<ZoomStatus> {
  requireAdmin(actor);
  const connection = await stored(env);
  // Without an account, the shared link is chosen already.
  if (!connection) {
    if (rooms === "own") throw new Failure("Conflict");
    return NONE;
  }
  if (rooms === "own") {
    if (connection.state === "disconnected") throw new Failure("Conflict");
    // The access may have ended without anybody noticing.
    await clientFor(env, connection)
      .authorize()
      .catch((error: unknown) => {
        const isRefused = error instanceof ZoomError && error.kind === "disconnected";
        throw isRefused ? new Failure("Conflict") : error;
      });
  }
  const db = openDb(env.DB);
  await commitChange(db, {
    actor,
    action: "zoom.rooms",
    target: "zoom",
    key: crypto.randomUUID(),
    input: { rooms },
    reason: "Chosen by the administrator",
    now: env.now(),
    writes: [
      db
        .update(zoomConnection)
        .set({ rooms })
        .where(
          and(
            eq(zoomConnection.id, 1),
            rooms === "own" ? eq(zoomConnection.state, "connected") : undefined,
          ),
        ),
    ],
    // Gives every booking ahead its own room. Those that have one keep it.
    cleanup: rooms === "own" && connection.rooms === "shared" ? [queueZoomJobs(env)] : [],
  });
  return readStatus(env);
}

interface ZoomConnectionOperations {
  readonly status: (actor: Me) => Effect.Effect<ZoomStatus, Failure>;
  readonly link: (actor: Me, credentials: ZoomCredentials) => Effect.Effect<ZoomLink, Failure>;
  readonly unlink: (actor: Me) => Effect.Effect<ZoomStatus, Failure>;
  readonly choose: (actor: Me, rooms: ZoomRooms) => Effect.Effect<ZoomStatus, Failure>;
}
export class ZoomConnection extends Context.Service<ZoomConnection, ZoomConnectionOperations>()(
  "academy/ZoomConnection",
) {
  static layer(env: ApiEnv): Layer.Layer<ZoomConnection> {
    return Layer.succeed(ZoomConnection, {
      status: (actor) => named("ZoomConnection.status", () => zoomStatus(env, actor)),
      link: (actor, credentials) =>
        named("ZoomConnection.link", () => linkZoom(env, actor, credentials)),
      unlink: (actor) => named("ZoomConnection.unlink", () => unlinkZoom(env, actor)),
      choose: (actor, rooms) =>
        named("ZoomConnection.choose", () => chooseRooms(env, actor, rooms)),
    });
  }
}
