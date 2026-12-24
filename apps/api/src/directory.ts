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

export function memberId(actor: Me): string {
  if (actor.portal !== "members" || actor.studentId === null) throw new Failure("Forbidden");
  return actor.studentId;
}

export async function memberProfile(db: D1Database, actor: Me): Promise<Contact> {
  const id = memberId(actor);
  const row = await db
    .prepare("SELECT id,name,email FROM students WHERE id=? AND user_id=?")
    .bind(id, actor.userId)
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
    reason: "Contact added by the administrator",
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

// Students who use this address, for contact or to sign in.
export async function studentsUsing(db: D1Database, email: string): Promise<StudentSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id,s.name,s.status FROM students s LEFT JOIN user u ON u.id=s.user_id
       WHERE lower(trim(s.email))=?1 OR u.email=?1 ORDER BY s.name,s.id`,
    )
    .bind(normalizeEmail(email))
    .all<StudentSummary>();
  return results;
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
  requireAdmin(actor);
  const after = cursor === null ? ["", ""] : parseCursor(cursor);
  const [rows, count] = await db.batch<StudentSummary & { total: number }>([
    db
      .prepare(
        `SELECT s.id,s.name,s.status FROM students s WHERE (s.name,s.id)>(?,?) ORDER BY s.name,s.id LIMIT ?`,
      )
      .bind(...after, pageSize + 1),
    db.prepare("SELECT count(*) AS total FROM students"),
  ]);
  const found = rows?.results ?? [];
  const items = found.slice(0, pageSize).map(({ id, name, status }) => ({ id, name, status }));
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
}

export async function readStudent(db: D1Database, actor: Me, id: string): Promise<Student> {
  requireAdmin(actor);
  const row = await db
    .prepare("SELECT id,name,email,status,enforce_credits FROM students WHERE id=?")
    .bind(id)
    .first<StudentRow>();
  if (!row) throw new Failure("NotFound");
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    status: row.status,
    enforceCredits: row.enforce_credits === 1,
  };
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
    reason: "Student added by the administrator",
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
  const { suspended } = input;
  // Only acceptance activates a student. Lifting a suspension restores the earlier state.
  const update = env.DB.prepare(
    `UPDATE students SET name=coalesce(?2,name), email=coalesce(?5,email), enforce_credits=coalesce(?3,enforce_credits),
       status=CASE ?4 WHEN 1 THEN 'suspended'
         WHEN 0 THEN CASE WHEN user_id IS NULL THEN 'pending' ELSE 'active' END
         ELSE status END
     WHERE id=?1`,
  ).bind(
    id,
    input.name ?? null,
    input.enforceCredits === undefined ? null : Number(input.enforceCredits),
    suspended === undefined ? null : Number(suspended),
    input.email ?? null,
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
  return readStudent(env.DB, actor, id);
}
