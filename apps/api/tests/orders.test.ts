import { OFFERS } from "@bubblychinese/contracts";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { audit } from "../src/schema/academy";
import { orders } from "../src/schema/orders";
import { BUYER, buy, FORM, shop } from "./shop";

test("an order copies its terms from the server and ignores a sent price", async () => {
  const { f, db, list, count, ines } = await shop();
  await Promise.all(
    OFFERS.map(({ id }) => buy(f, { ...BUYER, packageId: id, amountCents: 1, lessons: 99 })),
  );
  const stored = await list();
  for (const offer of OFFERS)
    expect(stored).toContainEqual(
      expect.objectContaining({
        lessons: offer.lessons,
        amountCents: offer.lessons * offer.lessonCents,
        state: "pending",
      }),
    );
  const order = stored.find((entry) => entry.lessons === 24);
  expect(order?.reference).toMatch(/^BCA-[2-9A-HJ-NP-Z]{6}$/u);
  expect(await (await ines("/admin/orders/" + order?.id)).json()).toMatchObject({
    name: "Lena Koch",
    email: "Lena@Example.test",
    weeks: 16,
    method: "wise",
    instructions: "",
    studentId: null,
    matches: [],
  });
  expect(await count("students")).toBe(2);
  const persisted = await db
    .select({
      offerId: orders.offerId,
      lessons: orders.lessons,
      weeks: orders.weeks,
      amountCents: orders.amountCents,
    })
    .from(orders)
    .where(eq(orders.id, order?.id ?? ""))
    .get();
  expect(persisted).toEqual({ offerId: "pack-24", lessons: 24, weeks: 16, amountCents: 84_000 });
});

test("a repeated order is stored once", async () => {
  const { f, count } = await shop();
  const twice = await Promise.all([1, 2].map(() => buy(f, BUYER, { key: "same-key-1" })));
  const [first, second] = await Promise.all(twice.map((response) => response.text()));
  expect(first).toContain("BCA-");
  expect(second).toBe(first);
  const replayed = await buy(
    f,
    { ...BUYER, form: { website: "", filledMs: FORM.filledMs - 500 } },
    { key: "same-key-1" },
  );
  expect(replayed.status).toBe(200);
  expect(await replayed.text()).toBe(first);
  expect(await count("orders")).toBe(1);
  expect((await buy(f, { ...BUYER, name: "Bo" }, { key: "same-key-1" })).status).toBe(409);
});

test("bot-like order submissions are refused without creating records or daily counts", async () => {
  const { f, count } = await shop();
  const refused = await Promise.all([
    buy(f, { ...BUYER, form: { website: "https://spam.example", filledMs: FORM.filledMs + 1000 } }),
    buy(f, { ...BUYER, form: { website: "", filledMs: FORM.filledMs - 1 } }),
  ]);
  expect(refused.map((response) => response.status)).toEqual([400, 400]);
  expect(await count("orders")).toBe(0);
  expect(await count("audit")).toBe(0);
  expect(await count("operations")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM lessons").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM calendar_jobs").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM outbox").first("n")).toBe(0);
  expect(
    await f.db.prepare("SELECT count(*) AS n FROM rate_limits WHERE key LIKE '%:day:%'").first("n"),
  ).toBe(0);
});

test("the answer looks the same for a student and a stranger", async () => {
  const { f } = await shop();
  const answers = await Promise.all(
    ["s-mei@example.test", "new@example.test"].map(async (email) => {
      const response = await buy(f, { ...BUYER, email });
      return [response.status, (await response.text()).replace(/BCA-\w{6}/u, "BCA")];
    }),
  );
  expect(answers[1]).toEqual(answers[0]);
});

test("unknown packages, methods and addresses are refused", async () => {
  const { f, count } = await shop();
  const refused = await Promise.all(
    [
      { packageId: "pack-1" },
      { packageId: "constructor" },
      { method: "stripe" },
      { email: "lena" },
      { name: " " },
    ].map((change) => buy(f, { ...BUYER, ...change })),
  );
  expect(refused.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
  expect(await count("orders")).toBe(0);
});

const statuses = async (next: (index: number) => Promise<Response>) =>
  (await Promise.all(Array.from({ length: 11 }, (_, index) => next(index))))
    .map((response) => response.status)
    .toSorted((a, b) => a - b);

test("one source or address can't flood the list", async () => {
  const { f } = await shop();
  const expected = [...Array.from({ length: 10 }, () => 200), 429];
  expect(
    await statuses((index) => buy(f, { ...BUYER, email: index + "@a.test" }, { source: "one" })),
  ).toEqual(expected);
  expect(await statuses(() => buy(f, { ...BUYER, email: "same@b.test" }))).toEqual(expected);
});

test("the website reaches nothing but ordering", async () => {
  const { f, mei } = await shop();
  const paths = ["/me", "/admin/orders", "/member/packages", "/admin/academy", "/invitations/x"];
  const closed = await Promise.all(
    paths.map((path) => f.request("/api/v1" + path, undefined, "public")),
  );
  expect(closed.map((response) => response.status)).toEqual([403, 403, 403, 403, 403]);
  expect((await f.request("/api/v1/guest/orders", undefined, "public")).status).toBe(404);
  expect((await mei("/guest/orders", "POST", BUYER)).status).toBe(403);
  expect((await mei("/admin/orders")).status).toBe(403);
});

test("Ines saves how to pay, and an order shows the text for its method", async () => {
  const { ines, place, db } = await shop();
  const saved = {
    timezone: "Europe/Berlin",
    wise: "Wise to @ines",
    paypal: "",
    bank: "Secret 123",
  };
  expect(await (await ines("/admin/academy")).json()).toMatchObject({ timezone: "Asia/Taipei" });
  expect(await (await ines("/admin/academy", "PATCH", saved)).json()).toEqual(saved);
  expect(await (await ines("/admin/academy")).json()).toEqual(saved);
  const wrong = await ines("/admin/academy", "PATCH", { ...saved, timezone: "Mars/Base" });
  expect(wrong.status).toBe(400);
  const order = await place();
  expect(await (await ines("/admin/orders/" + order.id)).json()).toMatchObject({
    instructions: "Wise to @ines",
  });
  const entries = await db.select().from(audit).all();
  expect(JSON.stringify(entries)).not.toContain("Secret 123");
});
