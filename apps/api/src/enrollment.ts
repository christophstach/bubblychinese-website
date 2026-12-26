import type { Portal } from "@bubblychinese/contracts";
import { and, eq, isNotNull } from "drizzle-orm";
import { accept } from "./acceptance";
import { requireAttempt } from "./attempts";
import { openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { limitSignIn } from "./limits";
import { hashPassword, verifyPassword } from "./passwords";
import { invitations, students } from "./schema/academy";
import { account, user } from "./schema/auth";

// Accepts an invitation with a password. The opened link has already proved the address.
// The account and its access are written together, so there is no half-finished account.
export async function enrollWithPassword(
  request: Request,
  env: ApiEnv,
  portal: Portal,
  input: { password: string; name?: string },
): Promise<void> {
  const attempt = await requireAttempt(env, request.headers, portal);
  await limitSignIn(request, env, attempt.email);
  const db = openDb(env.DB);
  const existing = await db
    .select({
      id: user.id,
      pending: user.pendingAttemptId,
      password: account.password,
    })
    .from(user)
    .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "credential")))
    .where(eq(user.email, attempt.email))
    .get();
  if (existing && existing.pending === null) {
    // Someone with an account must prove it is theirs. The link alone is not enough.
    if (existing.password === null) throw new Failure("Conflict");
    if ((await verifyPassword(env, input.password, existing.password)) === "invalid")
      throw new Failure("Unauthenticated");
    await accept(env, attempt, existing.id);
    return;
  }
  const invited = await db
    .select({ name: students.name })
    .from(invitations)
    .innerJoin(students, eq(students.id, invitations.studentId))
    .where(eq(invitations.id, attempt.invitationId))
    .get();
  const name = invited?.name ?? input.name;
  if (name === undefined) throw new Failure("Validation");
  const userId = crypto.randomUUID();
  const now = env.now();
  const password = await hashPassword(env, input.password);
  if (existing)
    // Left over from a trip to Google that never gained access.
    await db
      .delete(user)
      .where(and(eq(user.id, existing.id), isNotNull(user.pendingAttemptId)))
      .run();
  const createdAt = new Date(now);
  await accept(env, attempt, userId, [
    db.insert(user).values({
      id: userId,
      name,
      email: attempt.email,
      emailVerified: true,
      createdAt,
      updatedAt: createdAt,
    }),
    db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password,
      createdAt,
      updatedAt: createdAt,
    }),
  ]);
}
