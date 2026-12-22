import type { Me, Portal, Role } from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { authFor, SESSION_SECONDS } from "./auth";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";

type Access = Pick<Me, "roles" | "studentId" | "teacherId">;
interface AccessRow {
  role: Role;
  student_id: string | null;
  status: string | null;
  teacher_id: string | null;
}

export async function rolesFor(db: D1Database, userId: string, portal: Portal): Promise<Access> {
  const { results } = await db
    .prepare(
      `SELECT r.role, s.id AS student_id, s.status, t.id AS teacher_id FROM roles r
       LEFT JOIN students s ON s.user_id=r.user_id
       LEFT JOIN teachers t ON t.user_id=r.user_id
       WHERE r.user_id=? ORDER BY r.role`,
    )
    .bind(userId)
    .all<AccessRow>();
  const allowed = results.filter((row) =>
    portal === "members" ? row.role === "member" && row.status === "active" : row.role !== "member",
  );
  return {
    roles: allowed.map((row) => row.role),
    studentId: portal === "members" ? (allowed[0]?.student_id ?? null) : null,
    teacherId: portal === "admin" ? (allowed[0]?.teacher_id ?? null) : null,
  };
}

export interface Current {
  me: Me;
  sessionId: string;
  createdAt: number;
}

export async function currentSession(
  request: Request,
  env: ApiEnv,
  portal: Portal,
): Promise<Current> {
  const current = await authFor(env, portal).api.getSession({ headers: request.headers });
  if (!current || current.session.audience !== portal) throw new Failure("Unauthenticated");
  const createdAt = current.session.createdAt.getTime();
  if (env.now() - createdAt >= SESSION_SECONDS[portal] * 1000) throw new Failure("Unauthenticated");
  const access = await rolesFor(env.DB, current.user.id, portal);
  if (access.roles.length === 0) throw new Failure("Unauthenticated");
  return {
    me: { userId: current.user.id, portal, ...access },
    sessionId: current.session.id,
    createdAt,
  };
}

export const principal = async (request: Request, env: ApiEnv, portal: Portal): Promise<Me> =>
  (await currentSession(request, env, portal)).me;

export async function revokeAll(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM session WHERE user_id=?").bind(userId).run();
}
