import { expect, test } from "vitest";
import { deliverDue } from "../src/mail";
import { academy } from "./academy";
import { begin, mailbox, openLink, tokenIn } from "./mailbox";

const tom = { id: "tom" };

async function invited() {
  const base = await academy();
  const { f, ines } = base;
  f.env.STAGE = "production";
  await f.seedContact("c-one", "tom@example.test");
  await f.seedContact("c-other", "tom@example.test");
  const { messages, send } = mailbox();
  const invite = async () => {
    const response = await ines("/admin/students/s-tom/invitations", "POST", {
      email: "Tom@example.test",
      contactIds: ["c-one"],
      reason: "New student",
    });
    expect(response.status).toBe(200);
    await deliverDue(f.env, send);
    return tokenIn(messages.at(-1));
  };
  const state = async () => ({
    student: await f.db.prepare("SELECT user_id,status FROM students WHERE id='s-tom'").first(),
    contacts: await f.db.prepare("SELECT student_id FROM contacts ORDER BY id").raw(),
    users: await f.db.prepare("SELECT count(*) AS n FROM user").first("n"),
    memberRoles: await f.db
      .prepare("SELECT count(*) AS n FROM roles WHERE role='member'")
      .first("n"),
  });
  return { ...base, invite, state };
}

test("an invited student activates once and gets only the approved records", async () => {
  const { f, invite, state } = await invited();
  const token = await invite();
  const trip = await begin(f, "members", token);
  const url = new URL(trip.url);
  expect(url.searchParams.get("login_hint")).toBe("tom@example.test");
  const { location, cookie } = await trip.finish(tom);
  expect(location).toBe(f.env.ORIGINS.members + "/");
  const me = await f.request("/api/v1/me", { headers: { cookie } });
  expect(await me.json()).toMatchObject({ roles: ["member"], studentId: "s-tom" });
  expect(await state()).toMatchObject({
    student: { status: "active" },
    contacts: [["s-tom"], [null]],
    users: 3,
  });
  await expect(openLink(f, "members", token)).rejects.toThrow("404");
  const accounts = await f.db.prepare("SELECT * FROM account").all();
  expect(JSON.stringify(accounts.results)).not.toMatch(/google-(access|refresh)-token/u);
  const audit = await f.db
    .prepare("SELECT count(*) AS n FROM audit WHERE action='invitation.accept'")
    .first("n");
  expect(audit).toBe(1);
});

test("another or unverified Google address changes nothing", async () => {
  const { f, invite, state } = await invited();
  const token = await invite();
  const before = await state();
  for (const person of [{ id: "eve" }, { id: "tom", verified: false }, { id: "mei" }]) {
    // Each trip uses its own attempt, one after another.
    // oxlint-disable-next-line no-await-in-loop
    const result = await (await begin(f, "members", token)).finish(person);
    expect(result.location).toContain("/activate?error=invitation_mismatch");
    expect(result.cookie).toBe("");
  }
  expect(await state()).toEqual(before);
  expect((await (await begin(f, "members", token)).finish(tom)).cookie).not.toBe("");
});

test("the trip must end in the browser and attempt that started it", async () => {
  const { f, invite, state } = await invited();
  const token = await invite();
  const before = await state();
  const first = await begin(f, "members", token);
  const second = await begin(f, "members", token);
  const withoutAttempt = first.cookies.filter((cookie) => cookie !== first.attempt);
  const results = [
    await first.finish(tom, withoutAttempt),
    await second.finish(tom, [first.attempt, ...second.cookies.slice(1)]),
  ];
  for (const result of results) {
    expect(result.location).toContain("error=");
    expect(result.cookie).toBe("");
  }
  expect(await state()).toEqual(before);
});

test("access withdrawn during the trip to Google is not granted", async () => {
  const { f, invite, state } = await invited();
  const before = await state();
  const trip = await begin(f, "members", await invite());
  await invite();
  expect((await trip.finish(tom)).location).toContain("error=");
  expect(await state()).toEqual(before);
  const next = await begin(f, "members", await invite());
  await f.db.prepare("UPDATE students SET status='suspended' WHERE id='s-tom'").run();
  expect((await next.finish(tom)).location).toContain("error=");
  expect(await state()).toMatchObject({ users: before.users, memberRoles: before.memberRoles });
});

test("a record claimed meanwhile stops the whole activation", async () => {
  const { f, invite } = await invited();
  const token = await invite();
  const trip = await begin(f, "members", token);
  await f.db.prepare("UPDATE contacts SET student_id='s-mei' WHERE id='c-one'").run();
  const refused = await trip.finish(tom);
  expect(refused.location).toContain("/activate?error=invitation_unavailable");
  expect(refused.cookie).toBe("");
  const student = await f.db
    .prepare("SELECT user_id,status FROM students WHERE id='s-tom'")
    .first();
  expect(student).toEqual({ user_id: null, status: "pending" });
  // Once the conflict is gone, the same person can finish with the same link.
  await f.db.prepare("UPDATE contacts SET student_id=NULL WHERE id='c-one'").run();
  expect((await (await begin(f, "members", token)).finish(tom)).cookie).not.toBe("");
});
