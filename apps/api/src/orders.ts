import {
  findOffer,
  totalCents,
  type Me,
  type NewOrder,
  type Order,
  type OrderSummary,
  type Receipt,
  type StudentSummary,
} from "@bubblychinese/contracts";
import { lastDayOf, startOfNextDay } from "./academyTime";
import { normalizeEmail } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { limit, limitSource } from "./limits";
import { commitChange } from "./operations";
import { creditEntry } from "./packages";
import { readSettings } from "./settings";

const SHOWN = 100;
// No characters that are easily confused when someone types them into a bank form.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newReference = () =>
  "BCA-" +
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    LETTERS.charAt(byte % LETTERS.length),
  ).join("");

// Answers the same way for everyone, so it never shows who is already a student.
export async function placeOrder(
  request: Request,
  env: ApiEnv,
  input: NewOrder,
  key: string,
): Promise<{ reference: string }> {
  await limitSource(request, env, "order");
  await limit(env.DB, "order:target", normalizeEmail(input.email), env.now());
  const offer = findOffer(input.packageId);
  if (!offer) throw new Failure("Validation");
  const now = env.now();
  const newest = newReference();
  const reference = await commitChange(env.DB, {
    actor: { userId: "guest" },
    action: "order.place",
    target: "orders",
    key,
    input,
    reason: "Ordered on the website",
    now,
    writes: [
      env.DB.prepare(
        `INSERT INTO orders (id,reference,name,email,method,offer_id,lessons,weeks,amount_cents,created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`,
      ).bind(
        crypto.randomUUID(),
        newest,
        input.name,
        input.email,
        input.method,
        offer.id,
        offer.lessons,
        offer.weeks,
        totalCents(offer),
        now,
      ),
    ],
    result: newest,
  });
  return { reference };
}

interface OrderRow {
  id: string;
  reference: string;
  name: string;
  email: string;
  method: Order["method"];
  lessons: number;
  weeks: number;
  amount_cents: number;
  state: Order["state"];
  student_id: string | null;
  created_at: number;
}

const summary = (row: OrderRow): OrderSummary => ({
  id: row.id,
  reference: row.reference,
  name: row.name,
  lessons: row.lessons,
  amountCents: row.amount_cents,
  state: row.state,
  createdAt: row.created_at,
});

export async function listOrders(env: ApiEnv, actor: Me): Promise<OrderSummary[]> {
  requireAdmin(actor);
  const { results } = await env.DB.prepare(
    "SELECT * FROM orders ORDER BY state='pending' DESC,created_at DESC,rowid DESC LIMIT ?",
  )
    .bind(SHOWN)
    .all<OrderRow>();
  return results.map((row) => summary(row));
}

export async function readOrder(env: ApiEnv, actor: Me, id: string): Promise<Order> {
  requireAdmin(actor);
  const row = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first<OrderRow>();
  if (!row) throw new Failure("NotFound");
  const matches = await env.DB.prepare(
    `SELECT s.id,s.name,s.status FROM students s LEFT JOIN user u ON u.id=s.user_id
     WHERE lower(trim(s.email))=?1 OR u.email=?1 ORDER BY s.name,s.id`,
  )
    .bind(normalizeEmail(row.email))
    .all<StudentSummary>();
  const settings = await readSettings(env);
  return {
    ...summary(row),
    email: row.email,
    weeks: row.weeks,
    method: row.method,
    instructions: settings[row.method],
    studentId: row.student_id,
    matches: matches.results,
  };
}

// Payment, package and lessons are written together or not at all.
export async function confirmOrder(
  env: ApiEnv,
  actor: Me,
  id: string,
  receipt: Receipt,
  key: string,
): Promise<{ studentId: string }> {
  const order = await readOrder(env, actor, id);
  const { timezone } = await readSettings(env);
  const now = env.now();
  const studentId = receipt.studentId ?? crypto.randomUUID();
  const packageId = crypto.randomUUID();
  const reason = "Payment received for " + order.reference;
  const lastDay = lastDayOf(receipt.startsOn, order.weeks);
  const result = await commitChange(env.DB, {
    actor,
    action: "order.confirm",
    target: id,
    key,
    input: receipt,
    reason,
    now,
    writes: [
      ...(receipt.studentId === null
        ? [
            env.DB.prepare("INSERT INTO students (id,name,email,created_at) VALUES (?,?,?,?)").bind(
              studentId,
              order.name,
              order.email,
              now,
            ),
          ]
        : []),
      env.DB.prepare(
        `UPDATE orders SET state='paid',student_id=?1,closed_at=?2 WHERE id=?3 AND state='pending'
           AND EXISTS (SELECT 1 FROM students WHERE id=?1 AND status<>'suspended')`,
      ).bind(studentId, now, id),
      env.DB.prepare(
        `INSERT INTO payments (id,order_id,amount_cents,currency,method,received_on,created_at)
         VALUES (?,?,?,?,?,?,?)`,
      ).bind(
        crypto.randomUUID(),
        id,
        receipt.amountCents,
        receipt.currency,
        receipt.method,
        receipt.receivedOn,
        now,
      ),
      env.DB.prepare(
        `INSERT INTO packages (id,student_id,order_id,starts_on,last_day,expires_at,created_at)
         VALUES (?,?,?,?,?,?,?)`,
      ).bind(
        packageId,
        studentId,
        id,
        receipt.startsOn,
        lastDay,
        startOfNextDay(lastDay, timezone),
        now,
      ),
      creditEntry(env, {
        packageId,
        kind: "grant",
        lessons: order.lessons,
        reason,
        actor: actor.userId,
      }),
    ],
    result: studentId,
  });
  return { studentId: result };
}

export async function cancelOrder(
  env: ApiEnv,
  actor: Me,
  id: string,
  reason: string,
  key: string,
): Promise<Order> {
  await readOrder(env, actor, id);
  await commitChange(env.DB, {
    actor,
    action: "order.cancel",
    target: id,
    key,
    input: { reason },
    reason,
    now: env.now(),
    writes: [
      env.DB.prepare(
        "UPDATE orders SET state='cancelled',closed_at=? WHERE id=? AND state='pending'",
      ).bind(env.now(), id),
    ],
  });
  return readOrder(env, actor, id);
}
