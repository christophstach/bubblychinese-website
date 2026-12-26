import {
  findOffer,
  totalCents,
  type FormCheck,
  type Me,
  type NewOrder,
  type NextOrder,
  type OpenOrder,
  type Order,
  type OrderSummary,
  type Receipt,
} from "@bubblychinese/contracts";
import { and, desc, eq, exists, ne, sql, type SQL } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { lastDayOf, startOfNextDay } from "./academyTime";
import { commitChange } from "./batch";
import { normalizeEmail, openDb } from "./db";
import { memberId, memberProfile, requireAdmin, studentsUsing } from "./directory";
import { Failure } from "./failure";
import { checkForm } from "./formCheck";
import type { ApiEnv } from "./index";
import { limit, limitSource } from "./limits";
import { GUEST, replaySafe } from "./operations";
import { creditEntry } from "./packages";
import { named } from "./runtime";
import { students } from "./schema/academy";
import { orders, packages, payments } from "./schema/orders";
import { readSettings } from "./settings";

const SHOWN = 100;
// No characters that are easily confused when someone types them into a bank form.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newReference = () =>
  "BCA-" +
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    LETTERS.charAt(byte % LETTERS.length),
  ).join("");

// The terms come from the price list, never from the request.
function newOrder(
  env: ApiEnv,
  { packageId, method }: NextOrder,
  buyer: { name: string; email: string; orderedBy?: string },
) {
  const offer = findOffer(packageId);
  if (!offer) throw new Failure("Validation");
  return {
    ...buyer,
    id: crypto.randomUUID(),
    reference: newReference(),
    method,
    offerId: offer.id,
    lessons: offer.lessons,
    weeks: offer.weeks,
    amountCents: totalCents(offer),
    createdAt: env.now(),
  };
}

// Answers the same way for everyone, so it never shows who is already a student.
export async function placeOrder(
  request: Request,
  env: ApiEnv,
  input: NewOrder,
  form: FormCheck,
  key: string,
): Promise<{ reference: string }> {
  await limitSource(request, env, "order");
  await limit(env.DB, "order:target", normalizeEmail(input.email), env.now());
  const operation = { actor: GUEST, action: "order.place", target: "orders", key, input };
  const reference = await replaySafe(env.DB, operation, () => {
    checkForm(form);
    const order = newOrder(env, input, { name: input.name, email: input.email });
    const db = openDb(env.DB);
    return commitChange(db, {
      ...operation,
      reason: "Ordered on the website",
      now: order.createdAt,
      writes: [db.insert(orders).values(order)],
      result: order.reference,
    });
  });
  return { reference };
}

async function openOrders(env: ApiEnv, which: SQL | undefined): Promise<OpenOrder[]> {
  const [rows, settings] = await Promise.all([
    openDb(env.DB)
      .select({
        id: orders.id,
        reference: orders.reference,
        lessons: orders.lessons,
        weeks: orders.weeks,
        amountCents: orders.amountCents,
        method: orders.method,
      })
      .from(orders)
      .where(which)
      .orderBy(desc(orders.createdAt), desc(sql`rowid`))
      .limit(SHOWN)
      .all(),
    readSettings(env),
  ]);
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    lessons: row.lessons,
    weeks: row.weeks,
    amountCents: row.amountCents,
    method: row.method,
    instructions: settings[row.method],
  }));
}

// What a student ordered in the portal and hasn't paid yet.
export function myOrders(env: ApiEnv, actor: Me): Promise<OpenOrder[]> {
  return openOrders(env, and(eq(orders.orderedBy, memberId(actor)), eq(orders.state, "pending")));
}

export async function placeMyOrder(
  env: ApiEnv,
  actor: Me,
  input: NextOrder,
  key: string,
): Promise<OpenOrder> {
  const studentId = memberId(actor);
  await limit(env.DB, "order:student", studentId, env.now());
  const operation = { actor, action: "order.place", target: studentId, key, input };
  const id = await replaySafe(env.DB, operation, async () => {
    const { name, email } = await memberProfile(env.DB, actor);
    const order = newOrder(env, input, { name, email, orderedBy: studentId });
    const db = openDb(env.DB);
    return commitChange(db, {
      ...operation,
      reason: "Ordered in the student portal",
      now: order.createdAt,
      writes: [db.insert(orders).values(order)],
      result: order.id,
    });
  });
  const [placed] = await openOrders(env, eq(orders.id, id));
  if (!placed) throw new Failure("NotFound");
  return placed;
}

export function listOrders(env: ApiEnv, actor: Me): Promise<OrderSummary[]> {
  requireAdmin(actor);
  return openDb(env.DB)
    .select({
      id: orders.id,
      reference: orders.reference,
      name: orders.name,
      lessons: orders.lessons,
      amountCents: orders.amountCents,
      state: orders.state,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .orderBy(desc(sql`${orders.state} = 'pending'`), desc(orders.createdAt), desc(sql`rowid`))
    .limit(SHOWN)
    .all();
}

export async function readOrder(env: ApiEnv, actor: Me, id: string): Promise<Order> {
  requireAdmin(actor);
  const row = await openDb(env.DB)
    .select({
      id: orders.id,
      reference: orders.reference,
      name: orders.name,
      email: orders.email,
      method: orders.method,
      lessons: orders.lessons,
      weeks: orders.weeks,
      amountCents: orders.amountCents,
      state: orders.state,
      studentId: orders.studentId,
      createdAt: orders.createdAt,
      orderedBy: { id: students.id, name: students.name, status: students.status },
    })
    .from(orders)
    .leftJoin(students, eq(students.id, orders.orderedBy))
    .where(eq(orders.id, id))
    .get();
  if (!row) throw new Failure("NotFound");
  const [matches, settings] = await Promise.all([
    studentsUsing(env.DB, row.email),
    readSettings(env),
  ]);
  return {
    id: row.id,
    reference: row.reference,
    name: row.name,
    lessons: row.lessons,
    amountCents: row.amountCents,
    state: row.state,
    createdAt: row.createdAt,
    email: row.email,
    weeks: row.weeks,
    method: row.method,
    instructions: settings[row.method],
    studentId: row.studentId,
    orderedBy: row.orderedBy,
    matches,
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
  if (order.orderedBy && receipt.studentId !== order.orderedBy.id) throw new Failure("Validation");
  const { timezone } = await readSettings(env);
  const now = env.now();
  const studentId = receipt.studentId ?? crypto.randomUUID();
  const packageId = crypto.randomUUID();
  const reason = "Payment received for " + order.reference;
  const lastDay = lastDayOf(receipt.startsOn, order.weeks);
  const db = openDb(env.DB);
  const result = await commitChange(db, {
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
            db
              .insert(students)
              .values({ id: studentId, name: order.name, email: order.email, createdAt: now }),
          ]
        : []),
      db
        .update(orders)
        .set({ state: "paid", studentId, closedAt: now })
        .where(
          and(
            eq(orders.id, id),
            eq(orders.state, "pending"),
            exists(
              db
                .select({ id: students.id })
                .from(students)
                .where(and(eq(students.id, studentId), ne(students.status, "suspended"))),
            ),
          ),
        ),
      db.insert(payments).values({
        id: crypto.randomUUID(),
        orderId: id,
        amountCents: receipt.amountCents,
        currency: receipt.currency,
        method: receipt.method,
        receivedOn: receipt.receivedOn,
        createdAt: now,
      }),
      db.insert(packages).values({
        id: packageId,
        studentId,
        orderId: id,
        startsOn: receipt.startsOn,
        lastDay,
        expiresAt: startOfNextDay(lastDay, timezone),
        createdAt: now,
      }),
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
  const now = env.now();
  const db = openDb(env.DB);
  await commitChange(db, {
    actor,
    action: "order.cancel",
    target: id,
    key,
    input: { reason },
    reason,
    now,
    writes: [
      db
        .update(orders)
        .set({ state: "cancelled", closedAt: now })
        .where(and(eq(orders.id, id), eq(orders.state, "pending"))),
    ],
  });
  return readOrder(env, actor, id);
}

interface OrdersOperations {
  readonly place: (
    request: Request,
    input: NewOrder,
    form: FormCheck,
    key: string,
  ) => Effect.Effect<{ reference: string }, Failure>;
  readonly mine: (actor: Me) => Effect.Effect<OpenOrder[], Failure>;
  readonly placeMine: (
    actor: Me,
    input: NextOrder,
    key: string,
  ) => Effect.Effect<OpenOrder, Failure>;
  readonly list: (actor: Me) => Effect.Effect<OrderSummary[], Failure>;
  readonly read: (actor: Me, id: string) => Effect.Effect<Order, Failure>;
  readonly confirm: (
    actor: Me,
    id: string,
    receipt: Receipt,
    key: string,
  ) => Effect.Effect<{ studentId: string }, Failure>;
  readonly cancel: (
    actor: Me,
    id: string,
    reason: string,
    key: string,
  ) => Effect.Effect<Order, Failure>;
}
export class Orders extends Context.Service<Orders, OrdersOperations>()("academy/Orders") {
  static layer(env: ApiEnv): Layer.Layer<Orders> {
    return Layer.succeed(Orders, {
      place: (request, input, form, key) =>
        named("Orders.place", () => placeOrder(request, env, input, form, key)),
      mine: (actor) => named("Orders.mine", () => myOrders(env, actor)),
      placeMine: (actor, input, key) =>
        named("Orders.placeMine", () => placeMyOrder(env, actor, input, key)),
      list: (actor) => named("Orders.list", () => listOrders(env, actor)),
      read: (actor, id) => named("Orders.read", () => readOrder(env, actor, id)),
      confirm: (actor, id, receipt, key) =>
        named("Orders.confirm", () => confirmOrder(env, actor, id, receipt, key)),
      cancel: (actor, id, reason, key) =>
        named("Orders.cancel", () => cancelOrder(env, actor, id, reason, key)),
    });
  }
}
