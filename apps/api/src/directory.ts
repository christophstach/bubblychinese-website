import type {
  Contact,
  Me,
  NewPerson,
  Student,
  StudentChange,
  StudentPage,
  StudentSummary,
} from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { Context, type Effect, Layer, Result, Schema } from "effect";
import { commitChange } from "./batch";
import { normalizeEmail, openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { named } from "./runtime";
import { attempts, invitations, students } from "./schema/academy";
import { session, user } from "./schema/auth";

export function requireAdmin(actor: Me) {
  if (actor.portal !== "admin" || !actor.roles.includes("admin")) throw new Failure("Forbidden");
}

export function memberId(actor: Me): string {
  if (actor.portal !== "members" || actor.studentId === null) throw new Failure("Forbidden");
  return actor.studentId;
}

export async function memberProfile(db: D1Database, actor: Me): Promise<Contact> {
  const id = memberId(actor);
  const row = await openDb(db)
    .select({ id: students.id, name: students.name, email: students.email })
    .from(students)
    .where(and(eq(students.id, id), eq(students.userId, actor.userId)))
    .get();
  if (!row) throw new Failure("NotFound");
  return row;
}

// Students who use this address, for contact or to sign in.
export function studentsUsing(db: D1Database, email: string): Promise<StudentSummary[]> {
  const normalized = normalizeEmail(email);
  return openDb(db)
    .select({ id: students.id, name: students.name, status: students.status })
    .from(students)
    .leftJoin(user, eq(user.id, students.userId))
    .where(or(eq(sql`lower(trim(${students.email}))`, normalized), eq(user.email, normalized)))
    .orderBy(students.name, students.id)
    .all();
}

const CursorSchema = Schema.fromJsonString(Schema.Tuple([Schema.String, Schema.String]));
const decodeCursor = Schema.decodeUnknownResult(CursorSchema);

function parseCursor(cursor: string): readonly [string, string] {
  const result = decodeCursor(cursor);
  if (Result.isSuccess(result)) return result.success;
  throw new Failure("Validation");
}

export async function listStudents(
  db: D1Database,
  actor: Me,
  cursor: string | null,
  pageSize = 50,
): Promise<StudentPage> {
  requireAdmin(actor);
  const [afterName, afterId] = cursor === null ? ["", ""] : parseCursor(cursor);
  const orm = openDb(db);
  const [found, counted] = await orm.batch([
    orm
      .select({ id: students.id, name: students.name, status: students.status })
      .from(students)
      .where(sql`(${students.name},${students.id})>(${afterName},${afterId})`)
      .orderBy(students.name, students.id)
      .limit(pageSize + 1),
    orm.select({ total: count() }).from(students),
  ]);
  const items = found.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items,
    total: counted[0]?.total ?? 0,
    next: found.length > pageSize && last ? JSON.stringify([last.name, last.id]) : null,
  };
}

export async function readStudent(db: D1Database, actor: Me, id: string): Promise<Student> {
  requireAdmin(actor);
  const row = await openDb(db)
    .select({
      id: students.id,
      name: students.name,
      email: students.email,
      status: students.status,
    })
    .from(students)
    .where(eq(students.id, id))
    .get();
  if (!row) throw new Failure("NotFound");
  return row;
}

export async function createStudent(
  env: ApiEnv,
  actor: Me,
  input: NewPerson,
  key: string,
): Promise<Student> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const now = env.now();
  const newId = crypto.randomUUID();
  const id = await commitChange(db, {
    actor,
    action: "student.create",
    target: "students",
    key,
    input,
    reason: "Student added by the administrator",
    now,
    writes: [
      db
        .insert(students)
        .values({ id: newId, name: input.name, email: input.email, createdAt: now }),
    ],
    result: newId,
  });
  return readStudent(env.DB, actor, id);
}

export async function changeStudent(
  env: ApiEnv,
  actor: Me,
  id: string,
  input: StudentChange,
  key: string,
): Promise<Student> {
  await readStudent(env.DB, actor, id);
  const db = openDb(env.DB);
  const now = env.now();
  const { suspended } = input;
  // Only acceptance activates a student. Lifting a suspension restores the earlier state.
  const update = db
    .update(students)
    .set({
      name: input.name ?? students.name,
      email: input.email ?? students.email,
      status:
        suspended === undefined
          ? students.status
          : suspended
            ? "suspended"
            : sql`CASE WHEN ${students.userId} IS NULL THEN 'pending' ELSE 'active' END`.mapWith(
                students.status,
              ),
    })
    .where(eq(students.id, id));
  const studentUser = db
    .select({ userId: students.userId })
    .from(students)
    .where(eq(students.id, id));
  const studentInvitations = db
    .select({ id: invitations.id })
    .from(invitations)
    .where(eq(invitations.studentId, id));
  await commitChange(db, {
    actor,
    action: "student.change",
    target: id,
    key,
    input,
    reason: input.reason,
    now,
    writes: [update],
    cleanup: suspended
      ? [
          db
            .delete(session)
            .where(and(eq(session.audience, "members"), inArray(session.userId, studentUser))),
          db
            .update(attempts)
            .set({ consumedAt: now })
            .where(
              and(isNull(attempts.consumedAt), inArray(attempts.invitationId, studentInvitations)),
            ),
        ]
      : [],
  });
  return readStudent(env.DB, actor, id);
}

interface DirectoryOperations {
  readonly profile: (actor: Me) => Effect.Effect<Contact, Failure>;
  readonly list: (actor: Me, cursor: string | null) => Effect.Effect<StudentPage, Failure>;
  readonly read: (actor: Me, id: string) => Effect.Effect<Student, Failure>;
  readonly create: (actor: Me, input: NewPerson, key: string) => Effect.Effect<Student, Failure>;
  readonly change: (
    actor: Me,
    id: string,
    input: StudentChange,
    key: string,
  ) => Effect.Effect<Student, Failure>;
}
export class Directory extends Context.Service<Directory, DirectoryOperations>()(
  "academy/Directory",
) {
  static layer(env: ApiEnv): Layer.Layer<Directory> {
    return Layer.succeed(Directory, {
      profile: (actor) => named("Directory.profile", () => memberProfile(env.DB, actor)),
      list: (actor, cursor) => named("Directory.list", () => listStudents(env.DB, actor, cursor)),
      read: (actor, id) => named("Directory.read", () => readStudent(env.DB, actor, id)),
      create: (actor, input, key) =>
        named("Directory.create", () => createStudent(env, actor, input, key)),
      change: (actor, id, input, key) =>
        named("Directory.change", () => changeStudent(env, actor, id, input, key)),
    });
  }
}
