import { expect, onTestFinished, test } from "vitest";
import { ensureBootstrap } from "../src/acceptance";
import { deliverDue } from "../src/mail";
import { academy } from "./academy";
import { meStatus, PASSWORD, postAuth, signIn } from "./accounts";
import { holdCommits } from "./classroom";
import { fixture } from "./fixture";
import { begin, mailbox, openLink, tokenIn } from "./mailbox";

const EMAIL = "tom@example.test";

async function invited(studentId = "s-tom", email = EMAIL) {
  const base = await academy();
  const { f, ines } = base;
  f.env.STAGE = "production";
  const { messages, send } = mailbox();
  const response = await ines("/admin/students/" + studentId + "/invitations", "POST", {
    email,
    reason: "New student",
  });
  expect(response.status).toBe(200);
  await deliverDue(f.env, send);
  const token = tokenIn(messages.at(-1));
  const attempt = await openLink(f, "members", token);
  const enroll = async (password: string, cookie = attempt) =>
    (await postAuth(f, "/enroll/password", { password }, { cookie })).status;
  const users = () => f.db.prepare("SELECT count(*) AS n FROM user").first("n");
  return { ...base, token, attempt, enroll, users };
}

test("an invited student chooses a password and signs in with it", async () => {
  const { f, enroll } = await invited();
  expect(await enroll(PASSWORD)).toBe(204);
  const { status, cookie } = await signIn(f, " Tom@Example.test ");
  expect(status).toBe(204);
  const me = await f.request("/api/v1/me", { headers: { cookie } });
  expect(await me.json()).toMatchObject({ roles: ["member"], studentId: "s-tom" });
  expect((await signIn(f, EMAIL, "wrong password here")).status).toBe(401);
  expect((await signIn(f, "nobody@example.test")).status).toBe(401);
  expect((await signIn(f, EMAIL, PASSWORD, { portal: "admin" })).status).toBe(403);
  const stored = await f.db.prepare("SELECT * FROM account").all();
  expect(JSON.stringify(stored.results)).not.toContain(PASSWORD);
});

test("without a usable invitation no password account is created", async () => {
  const { enroll, users } = await invited();
  const before = await users();
  expect(await enroll(PASSWORD, "")).toBe(404);
  expect(await enroll("too short")).toBe(400);
  expect(await enroll("x".repeat(129))).toBe(400);
  expect(await users()).toBe(before);
});

test("two tabs create one account", async () => {
  const { f, token, enroll, users } = await invited();
  const before = Number(await users());
  const second = await openLink(f, "members", token);
  const statuses = await Promise.all([enroll(PASSWORD), enroll("another long password", second)]);
  expect(statuses.filter((status) => status === 204)).toHaveLength(1);
  expect(await users()).toBe(before + 1);
});

test("an existing Google student cannot be taken over with a new password", async () => {
  const { f, enroll } = await invited("s-mei", "mei@example.test");
  expect(await enroll(PASSWORD)).toBe(409);
  expect((await signIn(f, "mei@example.test")).status).toBe(401);
});

test("an existing student accepts another invitation with the current password only", async () => {
  const { f, ines, enroll } = await invited();
  expect(await enroll(PASSWORD)).toBe(204);
  const { messages, send } = mailbox();
  await ines("/admin/students/s-tom/invitations", "POST", {
    email: EMAIL,
    reason: "Second course",
  });
  await deliverDue(f.env, send);
  const attempt = await openLink(f, "members", tokenIn(messages[0]));
  expect(await enroll("a different password", attempt)).toBe(401);
  expect(await enroll(PASSWORD, attempt)).toBe(204);
});

test("a Google trip that never finished does not block a password", async () => {
  const { f, token, enroll, users } = await invited();
  const before = Number(await users());
  const trip = await begin(f, "members", token);
  // The account exists by then, but the commit that grants access fails.
  const release = holdCommits(f, () => Promise.reject(new Error("D1 is down")));
  expect((await trip.finish({ id: "tom" })).cookie).toBe("");
  release();
  expect(await users()).toBe(before + 1);
  expect(await enroll(PASSWORD)).toBe(204);
  expect((await signIn(f, EMAIL)).status).toBe(204);
});

test("password guesses are throttled per address across sources", async () => {
  const { f } = await invited();
  const guesses = Array.from({ length: 11 }, () => signIn(f, EMAIL, "wrong password here"));
  const statuses = (await Promise.all(guesses)).map((guess) => guess.status);
  expect(statuses.filter((status) => status === 429)).toHaveLength(1);
  f.advance(10 * 60_000);
  expect((await signIn(f, EMAIL, "wrong password here")).status).toBe(401);
});

test("a new pepper replaces the old hash at the next sign-in", async () => {
  const { f, enroll } = await invited();
  await enroll(PASSWORD);
  const stored = () =>
    f.db.prepare("SELECT password FROM account WHERE provider_id='credential'").first("password");
  const before = await stored();
  f.env.PASSWORD_PEPPER_PREVIOUS = f.env.PASSWORD_PEPPER;
  f.env.PASSWORD_PEPPER = "rotated-pepper-rotated-pepper-xx";
  expect((await signIn(f, EMAIL)).status).toBe(204);
  expect(await stored()).not.toBe(before);
  delete f.env.PASSWORD_PEPPER_PREVIOUS;
  expect((await signIn(f, EMAIL)).status).toBe(204);
});

test("the first administrator can use a password", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  f.env.STAGE = "production";
  f.env.ADMIN_EMAIL = "ines@example.test";
  const { messages, send } = mailbox();
  await ensureBootstrap(f.env);
  await deliverDue(f.env, send);
  const cookie = await openLink(f, "admin", tokenIn(messages[0]));
  const options = { portal: "admin", cookie } as const;
  const unnamed = await postAuth(f, "/enroll/password", { password: PASSWORD }, options);
  expect(unnamed.status).toBe(400);
  const named = await postAuth(
    f,
    "/enroll/password",
    { password: PASSWORD, name: "Ines" },
    options,
  );
  expect(named.status).toBe(204);
  const session = await signIn(f, "ines@example.test", PASSWORD, { portal: "admin" });
  expect(await meStatus(f, session.cookie, "admin")).toBe(200);
  expect(await f.db.prepare("SELECT name FROM user").first("name")).toBe("Ines");
});
