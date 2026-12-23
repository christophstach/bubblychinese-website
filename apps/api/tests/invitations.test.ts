import { InvitationStatusSchema, IssuedInvitationSchema } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { requireAttempt } from "../src/attempts";
import { unseal } from "../src/secrets";
import { academy } from "./academy";

const DAY = 86_400_000;
const decodeStatus = Schema.decodeUnknownSync(InvitationStatusSchema);
const decodeIssued = Schema.decodeUnknownSync(IssuedInvitationSchema);
const decodeHistory = Schema.decodeUnknownSync(Schema.Array(InvitationStatusSchema));

async function invitations() {
  const base = await academy();
  const { f, ines } = base;
  await f.seedContact("c-one", "tom@example.test");
  await f.seedContact("c-two", "tom@example.test");
  const input = { email: "Tom@Example.test", contactIds: ["c-one"], reason: "New student" };
  const send = async (body: object = input, key?: string) => {
    const response = await ines("/admin/students/s-tom/invitations", "POST", body, key);
    expect(response.status).toBe(200);
    return decodeStatus(await response.json());
  };
  const tokenFor = async (id: string) => {
    const row = await f.db
      .prepare("SELECT id,ciphertext FROM outbox WHERE invitation_id=?")
      .bind(id)
      .first<{ id: string; ciphertext: string }>();
    return unseal(f.env.MAIL_SECRET, row?.id ?? "", row?.ciphertext ?? "");
  };
  const exchange = (token: string, portal: "members" | "admin" = "members") =>
    f.request(
      "/api/v1/invitations/exchange",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      },
      portal,
    );
  const attempt = (response: Response) =>
    requireAttempt(
      f.env,
      new Headers({ cookie: response.headers.getSetCookie().join("").split(";", 1).join("") }),
      "members",
    );
  const history = async () =>
    decodeHistory(await (await ines("/admin/students/s-tom/invitations")).json());
  return { ...base, input, send, tokenFor, exchange, attempt, history };
}

test("a link proves the address without accepting anything", async () => {
  const { f, send, tokenFor, exchange, attempt, history } = await invitations();
  const invite = await send();
  expect(invite).toMatchObject({ version: 1, state: "open", delivery: "queued" });
  expect(invite.expiresAt - f.env.now()).toBe(7 * DAY);
  const response = await exchange(await tokenFor(invite.id));
  expect(response.status).toBe(200);
  expect(await response.clone().json()).toEqual({
    email: "tom@example.test",
    expiresAt: f.env.now() + 600_000,
  });
  const [cookie = ""] = response.headers.getSetCookie();
  expect(cookie).toMatch(/^__Host-members\.attempt=.+Secure; HttpOnly; SameSite=Lax$/u);
  expect(await attempt(response)).toMatchObject({ invitationId: invite.id, version: 1 });
  expect((await history())[0]?.state).toBe("open");
  const owner = await f.db.prepare("SELECT student_id FROM contacts WHERE id='c-one'").first();
  expect(owner).toEqual({ student_id: null });
  f.advance(600_000);
  await expect(attempt(response)).rejects.toMatchObject({ tag: "NotFound" });
});

test("replacement cancels pending proof and keeps approved contacts", async () => {
  const { f, input, send, tokenFor, exchange, attempt, history } = await invitations();
  const first = await send();
  const oldToken = await tokenFor(first.id);
  const proof = await exchange(oldToken);
  const second = await send({ ...input, contactIds: ["c-two"], reason: "Sent again" });
  expect(second.version).toBe(2);
  expect(second.contactIds.toSorted()).toEqual(["c-one", "c-two"]);
  await expect(attempt(proof)).rejects.toMatchObject({ tag: "NotFound" });
  expect((await exchange(oldToken)).status).toBe(404);
  expect((await history()).map((entry) => [entry.state, entry.delivery])).toEqual([
    ["open", "queued"],
    ["revoked", "cancelled"],
  ]);
  const kept = await f.db
    .prepare("SELECT ciphertext FROM outbox WHERE invitation_id=?")
    .bind(first.id)
    .first();
  expect(kept).toEqual({ ciphertext: null });
});

test("every unusable link gives the same answer", async () => {
  const { f, ines, send, tokenFor, exchange } = await invitations();
  const invite = await send();
  const token = await tokenFor(invite.id);
  const wrongPortal = await exchange(token, "admin");
  const unknown = await exchange("not-a-token");
  f.advance(7 * DAY);
  const expired = await exchange(token);
  f.advance(-7 * DAY);
  const revoked = await ines("/admin/invitations/" + invite.id + "/revoke", "POST", {
    reason: "Wrong person",
  });
  expect(revoked.status).toBe(204);
  const afterRevocation = await exchange(token);
  const answers = [wrongPortal, unknown, expired, afterRevocation];
  expect(answers.map((response) => response.status)).toEqual([404, 404, 404, 404]);
  const tags = await Promise.all(answers.map((response) => response.json()));
  for (const body of tags) expect(body).toMatchObject({ _tag: "NotFound" });
});

test("retries send one invitation and conflicts change nothing", async () => {
  const { f, ines, mei, input, send, history } = await invitations();
  const [first, retry] = await Promise.all([send(input, "retry-key"), send(input, "retry-key")]);
  expect(retry.id).toBe(first.id);
  expect((await send(input, "retry-key")).id).toBe(first.id);
  expect(await f.db.prepare("SELECT count(*) AS n FROM outbox").first("n")).toBe(1);
  await f.db.prepare("UPDATE contacts SET student_id='s-mei' WHERE id='c-two'").run();
  const refused = await Promise.all([
    ines("/admin/students/s-tom/invitations", "POST", { ...input, email: "else@example.test" }),
    ines("/admin/students/s-tom/invitations", "POST", { ...input, contactIds: ["c-two"] }),
    ines("/admin/students/missing/invitations", "POST", input),
    mei("/admin/students/s-tom/invitations", "POST", input),
  ]);
  expect(refused.map((response) => response.status)).toEqual([409, 409, 404, 403]);
  expect(await history()).toEqual([first]);
});

test("Ines gets the link once, to send herself", async () => {
  const { f, ines, input, tokenFor, exchange } = await invitations();
  const invite = async () =>
    decodeIssued(
      await (await ines("/admin/students/s-tom/invitations", "POST", input, "one-key-1")).json(),
    );
  const first = await invite();
  expect(first.link).toBe(f.env.ORIGINS.members + "/activate#" + (await tokenFor(first.id)));
  expect((await exchange(first.link?.split("#")[1] ?? "")).status).toBe(200);
  // The link is not stored in readable form, so a repeated request cannot show it again.
  expect(await invite()).toMatchObject({ id: first.id, link: null });
});

test("tokens are never stored or shown in readable form", async () => {
  const { f, send, tokenFor, exchange, history } = await invitations();
  const invite = await send();
  const token = await tokenFor(invite.id);
  const response = await exchange(token);
  const secret = response.headers.getSetCookie().join("").split(/[=;]/u)[1] ?? "";
  expect(secret.length).toBeGreaterThan(40);
  const tables = ["invitations", "attempts", "outbox", "operations", "audit", "rate_limits"];
  const dump = JSON.stringify([
    await history(),
    ...(await f.db.batch(tables.map((table) => f.db.prepare("SELECT * FROM " + table)))).map(
      (table) => table.results,
    ),
  ]);
  expect(dump).toContain(invite.id);
  expect(dump).not.toContain(token);
  expect(dump).not.toContain(secret);
});
