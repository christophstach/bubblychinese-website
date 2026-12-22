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
import { normalizeEmail } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";

export function requireAdmin(actor: Me) {
  if (actor.portal !== "admin" || !actor.roles.includes("admin")) throw new Failure("Forbidden");
}
function requireStaff(actor: Me) {
  if (actor.portal !== "admin") throw new Failure("Forbidden");
}

// A SQL condition limiting students to those this person may see, with its bindings.
function visible(actor: Me): [string, string[]] {
  if (actor.roles.includes("admin")) return ["1=1", []];
  return [
    "EXISTS (SELECT 1 FROM assignments a WHERE a.student_id=s.id AND a.teacher_id=? AND a.ends_at IS NULL)",
    [actor.teacherId ?? ""],
  ];
}

export async function memberProfile(db: D1Database, actor: Me): Promise<Contact> {
  if (actor.portal !== "members" || actor.studentId === null) throw new Failure("Forbidden");
  const row = await db
    .prepare("SELECT id,name,email FROM students WHERE id=? AND user_id=?")
    .bind(actor.studentId, actor.userId)
    .first<Contact>();
  if (!row) throw new Failure("NotFound");
  return row;
}

export async function searchContacts(db: D1Database, actor: Me, search = ""): Promise<Contact[]> {
  requireAdmin(actor);
  const term = search.trim().toLowerCase();
  const { results } = await db
    .prepare(
      `SELECT id,name,email FROM contacts
       WHERE student_id IS NULL AND (instr(email_key,?1)>0 OR instr(lower(name),?1)>0)
       ORDER BY created_at DESC,id LIMIT 50`,
    )
    .bind(term)
    .all<Contact>();
  return results;
}

export async function createContact(
  env: ApiEnv,
  actor: Me,
  input: NewPerson,
  key: string,
): Promise<Contact> {
  requireAdmin(actor);
  const newId = crypto.randomUUID();
  const id = await commitChange(env.DB, {
    actor,
    action: "contact.create",
    target: "contacts",
    key,
    input,
    reason: "Contact added by staff",
    now: env.now(),
    writes: [
      env.DB.prepare(
        "INSERT INTO contacts (id,name,email,email_key,created_at) VALUES (?1,?2,?3,?4,?5)",
      ).bind(newId, input.name, input.email, normalizeEmail(input.email), env.now()),
    ],
    result: newId,
  });
  const row = await env.DB.prepare("SELECT id,name,email FROM contacts WHERE id=?")
    .bind(id)
    .first<Contact>();
  if (!row) throw new Failure("NotFound");
  return row;
}

function parseCursor(cursor: string): [string, string] {
  try {
    const value: unknown = JSON.parse(cursor);
    if (Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "string")
      return [value[0], value[1]];
  } catch {
    // Fall through to the same answer as any other unusable cursor.
  }
  throw new Failure("Validation");
}

export async function listStudents(
  db: D1Database,
  actor: Me,
  cursor: string | null,
  pageSize = 50,
): Promise<StudentPage> {
  requireStaff(actor);
  const [scope, bindings] = visible(actor);
  const after = cursor === null ? ["", ""] : parseCursor(cursor);
  const [rows, count] = await db.batch<StudentSummary & { total: number }>([
    db
      .prepare(
        `SELECT s.id,s.name FROM students s WHERE ${scope} AND (s.name,s.id)>(?,?) ORDER BY s.name,s.id LIMIT ?`,
      )
      .bind(...bindings, ...after, pageSize + 1),
    db.prepare(`SELECT count(*) AS total FROM students s WHERE ${scope}`).bind(...bindings),
  ]);
  const found = rows?.results ?? [];
  const items = found.slice(0, pageSize).map(({ id, name }) => ({ id, name }));
  const last = items.at(-1);
  return {
    items,
    total: count?.results[0]?.total ?? 0,
    next: found.length > pageSize && last ? JSON.stringify([last.name, last.id]) : null,
  };
}

interface StudentRow extends Contact {
  status: Student["status"];
  enforce_credits: number;
  teacher_ids: string | null;
}

export async function readStudent(
  db: D1Database,
  actor: Me,
  id: string,
): Promise<Student | StudentSummary> {
  requireStaff(actor);
  const [scope, bindings] = visible(actor);
  const row = await db
    .prepare(
      `SELECT s.id,s.name,s.email,s.status,s.enforce_credits,
         (SELECT group_concat(a.teacher_id) FROM assignments a WHERE a.student_id=s.id AND a.ends_at IS NULL) AS teacher_ids
       FROM students s WHERE ${scope} AND s.id=?`,
    )
    .bind(...bindings, id)
    .first<StudentRow>();
  if (!row) throw new Failure("NotFound");
  if (!actor.roles.includes("admin")) return { id: row.id, name: row.name };
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    status: row.status,
    enforceCredits: row.enforce_credits === 1,
    teacherIds: row.teacher_ids?.split(",") ?? [],
  };
}

async function readFullStudent(db: D1Database, actor: Me, id: string): Promise<Student> {
  requireAdmin(actor);
  const student = await readStudent(db, actor, id);
  if (!("status" in student)) throw new Failure("Forbidden");
  return student;
}

export async function createStudent(
  env: ApiEnv,
  actor: Me,
  input: NewPerson,
  key: string,
): Promise<Student> {
  requireAdmin(actor);
  const newId = crypto.randomUUID();
  const id = await commitChange(env.DB, {
    actor,
    action: "student.create",
    target: "students",
    key,
    input,
    reason: "Student added by staff",
    now: env.now(),
    writes: [
      env.DB.prepare("INSERT INTO students (id,name,email,created_at) VALUES (?,?,?,?)").bind(
        newId,
        input.name,
        input.email,
        env.now(),
      ),
    ],
    result: newId,
  });
  return readFullStudent(env.DB, actor, id);
}

export async function changeStudent(
  env: ApiEnv,
  actor: Me,
  id: string,
  input: StudentChange,
  key: string,
): Promise<Student> {
  await readFullStudent(env.DB, actor, id);
  const { suspended } = input;
  // Only acceptance activates a student. Lifting a suspension restores the earlier state.
  const update = env.DB.prepare(
    `UPDATE students SET name=coalesce(?2,name), enforce_credits=coalesce(?3,enforce_credits),
       status=CASE ?4 WHEN 1 THEN 'suspended'
         WHEN 0 THEN CASE WHEN user_id IS NULL THEN 'pending' ELSE 'active' END
         ELSE status END
     WHERE id=?1`,
  ).bind(
    id,
    input.name ?? null,
    input.enforceCredits === undefined ? null : Number(input.enforceCredits),
    suspended === undefined ? null : Number(suspended),
  );
  await commitChange(env.DB, {
    actor,
    action: "student.change",
    target: id,
    key,
    input,
    reason: input.reason,
    now: env.now(),
    writes: [update],
    cleanup: suspended
      ? [
          env.DB.prepare(
            "DELETE FROM session WHERE audience='members' AND user_id=(SELECT user_id FROM students WHERE id=?)",
          ).bind(id),
          env.DB.prepare(
            `UPDATE attempts SET consumed_at=? WHERE consumed_at IS NULL
             AND invitation_id IN (SELECT id FROM invitations WHERE student_id=?)`,
          ).bind(env.now(), id),
        ]
      : [],
  });
  return readFullStudent(env.DB, actor, id);
}
