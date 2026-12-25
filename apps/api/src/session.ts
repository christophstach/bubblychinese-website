import type { Me, Portal } from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import { Context, Effect, Layer } from "effect";
import { authBeforeRequests, authFor, SESSION_SECONDS } from "./auth";
import { openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { fromPromise, noEnvironment } from "./runtime";
import { roles, students } from "./schema/academy";

type Access = Pick<Me, "roles" | "studentId">;

export async function rolesFor(db: D1Database, userId: string, portal: Portal): Promise<Access> {
  const rows = await openDb(db)
    .select({ role: roles.role, studentId: students.id, status: students.status })
    .from(roles)
    .leftJoin(students, eq(students.userId, roles.userId))
    .where(eq(roles.userId, userId))
    .orderBy(roles.role)
    .all();
  const allowed = rows.filter((row) =>
    portal === "members" ? row.role === "member" && row.status === "active" : row.role === "admin",
  );
  return {
    roles: allowed.map((row) => row.role),
    studentId: portal === "members" ? (allowed[0]?.studentId ?? null) : null,
  };
}

export interface Current {
  me: Me;
  sessionId: string;
  createdAt: number;
}

// The environment is first asked for once there is a session.
const readCurrent = Effect.fn("Identity.current")(function* (
  auth: ReturnType<typeof authFor>,
  environment: () => ApiEnv,
  request: Request,
  portal: Portal,
) {
  const current = yield* fromPromise(() => auth.api.getSession({ headers: request.headers }));
  if (!current || current.session.audience !== portal) return yield* new Failure("Unauthenticated");
  const env = environment();
  const createdAt = current.session.createdAt.getTime();
  if (env.now() - createdAt >= SESSION_SECONDS[portal] * 1000)
    return yield* new Failure("Unauthenticated");
  const access = yield* fromPromise(() => rolesFor(env.DB, current.user.id, portal));
  if (access.roles.length === 0) return yield* new Failure("Unauthenticated");
  return {
    me: { userId: current.user.id, portal, ...access },
    sessionId: current.session.id,
    createdAt,
  };
});

interface IdentityOperations {
  readonly current: (request: Request, portal: Portal) => Effect.Effect<Current, Failure>;
}
// Says who is signed in. Its layer knows the environment only, never a person.
export class Identity extends Context.Service<Identity, IdentityOperations>()("academy/Identity") {
  static layer(env: ApiEnv): Layer.Layer<Identity> {
    return Layer.succeed(Identity, {
      current: (request, portal) =>
        Effect.suspend(() => readCurrent(authFor(env, portal), () => env, request, portal)),
    });
  }
}

// For the calendar's connection, which doesn't run as an Effect yet.
export const currentSession = (request: Request, env: ApiEnv, portal: Portal): Promise<Current> =>
  Effect.runPromise(readCurrent(authFor(env, portal), () => env, request, portal));

// Asks once who a stranger is. Nothing of it is kept.
export async function warmUpIdentity(): Promise<void> {
  const stranger = new Request("https://start.invalid/");
  const answer = readCurrent(authBeforeRequests(), noEnvironment, stranger, "members");
  await Effect.runPromise(Effect.flip(answer));
  // A stranger has no roles to read, and the first query takes about 2 ms to write. Without a
  // database, this one is only written.
  new QueryBuilder()
    .select({ role: roles.role, status: students.status })
    .from(roles)
    .leftJoin(students, eq(students.userId, roles.userId))
    .where(eq(roles.userId, ""))
    .orderBy(roles.role)
    .toSQL();
}
