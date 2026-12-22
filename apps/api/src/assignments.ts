import type { Me } from "@bubblychinese/contracts";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";

const live = (env: ApiEnv, studentId: string, teacherId: string) =>
  env.DB.prepare(
    "SELECT id FROM assignments WHERE student_id=? AND teacher_id=? AND ends_at IS NULL",
  )
    .bind(studentId, teacherId)
    .first<string>("id");

export async function assign(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  teacherId: string,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const known = await env.DB.prepare(
    "SELECT 1 AS found FROM students s, teachers t WHERE s.id=? AND t.id=?",
  )
    .bind(studentId, teacherId)
    .first("found");
  if (known === null) throw new Failure("NotFound");
  if ((await live(env, studentId, teacherId)) !== null) return;
  await commitChange(env.DB, {
    actor,
    action: "assignment.start",
    target: studentId,
    key,
    input: { teacherId },
    reason: "Teacher assigned by staff",
    now: env.now(),
    writes: [
      env.DB.prepare(
        "INSERT INTO assignments (id,teacher_id,student_id,starts_at) VALUES (?,?,?,?)",
      ).bind(crypto.randomUUID(), teacherId, studentId, env.now()),
    ],
  });
}

// Ends the assignment and keeps it as history.
export async function unassign(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  teacherId: string,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const id = await live(env, studentId, teacherId);
  if (id === null) return;
  await commitChange(env.DB, {
    actor,
    action: "assignment.end",
    target: studentId,
    key,
    input: { teacherId },
    reason: "Teacher unassigned by staff",
    now: env.now(),
    writes: [
      env.DB.prepare("UPDATE assignments SET ends_at=? WHERE id=? AND ends_at IS NULL").bind(
        env.now(),
        id,
      ),
    ],
  });
}
