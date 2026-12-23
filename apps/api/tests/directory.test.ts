import { StudentPageSchema } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { academy } from "./academy";

const studentPage = Schema.decodeUnknownSync(StudentPageSchema);

test("Ines sees every student once across pages", async () => {
  const { f, ines } = await academy();
  const ids = Array.from({ length: 60 }, (_, index) => "s-" + index);
  await Promise.all(ids.map((id) => f.seedStudent(id)));
  const first = studentPage(await (await ines("/admin/students")).json());
  expect([first.items.length, first.total]).toEqual([50, 62]);
  const next = encodeURIComponent(first.next ?? "");
  const second = studentPage(await (await ines("/admin/students?cursor=" + next)).json());
  expect(second.next).toBeNull();
  const seen = [...first.items, ...second.items].map((student) => student.id);
  expect(new Set(seen)).toEqual(new Set([...ids, "s-mei", "s-tom"]));
  expect(seen).toHaveLength(62);
  expect(await (await ines("/admin/students/s-mei")).json()).toEqual({
    id: "s-mei",
    name: "Test",
    email: "s-mei@example.test",
    status: "active",
    enforceCredits: true,
  });
});

test("members cannot administer and see only themselves", async () => {
  const { mei } = await academy();
  const denied = await Promise.all([
    mei("/admin/contacts"),
    mei("/admin/contacts", "POST", { name: "Ana", email: "ana@example.test" }),
    mei("/admin/students", "POST", { name: "Ana", email: "ana@example.test" }),
    mei("/admin/students"),
    mei("/admin/students/s-mei"),
    mei("/admin/students/s-mei", "PATCH", { name: "X", reason: "test" }),
  ]);
  expect(denied.map((response) => response.status)).toEqual([403, 403, 403, 403, 403, 403]);
  expect(await (await mei("/member/profile?id=s-tom")).json()).toMatchObject({ id: "s-mei" });
});

test("contacts sharing an address stay separate and retries create one", async () => {
  const { f, ines } = await academy();
  const ana = { name: "Ana", email: "Ana@Example.test" };
  const [first, retry] = await Promise.all([
    ines("/admin/contacts", "POST", ana, "same-key-1"),
    ines("/admin/contacts", "POST", ana, "same-key-1"),
  ]);
  expect(first.status).toBe(200);
  expect(await retry.json()).toEqual(await first.json());
  expect((await ines("/admin/contacts", "POST", ana, "other-key-1")).status).toBe(200);
  const reused = await ines("/admin/contacts", "POST", { ...ana, name: "Bo" }, "same-key-1");
  expect(reused.status).toBe(409);
  const found: unknown = await (await ines("/admin/contacts?search=ana@example")).json();
  expect(found).toHaveLength(2);
  expect(await f.db.prepare("SELECT count(*) AS n FROM audit").first("n")).toBe(2);
});

test("Ines can correct a name or address, and the list shows who is active", async () => {
  const { ines } = await academy();
  const change = { name: "Mei Chen", email: "mei.chen@example.test", reason: "Corrected" };
  const changed = await ines("/admin/students/s-mei", "PATCH", change);
  expect(await changed.json()).toMatchObject({ name: "Mei Chen", email: "mei.chen@example.test" });
  const { items } = studentPage(await (await ines("/admin/students")).json());
  expect(items).toEqual([
    { id: "s-mei", name: "Mei Chen", status: "active" },
    { id: "s-tom", name: "Test", status: "pending" },
  ]);
});

test("suspension ends access and restoring returns the earlier state", async () => {
  const { mei, ines } = await academy();
  expect((await mei("/member/profile")).status).toBe(200);
  const suspend = { suspended: true, reason: "Asked to pause" };
  const suspended = await ines("/admin/students/s-mei", "PATCH", suspend);
  expect(await suspended.json()).toMatchObject({ status: "suspended" });
  expect((await mei("/member/profile")).status).toBe(401);
  const restore = { suspended: false, reason: "Returned" };
  const [active, pending] = await Promise.all([
    ines("/admin/students/s-mei", "PATCH", restore),
    ines("/admin/students/s-tom", "PATCH", restore),
  ]);
  expect(await active.json()).toMatchObject({ status: "active", enforceCredits: true });
  expect(await pending.json()).toMatchObject({ status: "pending" });
});

test("invalid input is rejected before anything is written", async () => {
  const { f, ines } = await academy();
  const rejected = await Promise.all([
    ines("/admin/contacts", "POST", { name: "Ana", email: "not an address" }),
    ines("/admin/contacts", "POST", { name: " ", email: "ana@example.test" }),
    ines("/admin/contacts", "POST", { name: "Ana", email: "ana@example.test" }, "short"),
    ines("/admin/students/s-mei", "PATCH", { suspended: true }),
    ines("/admin/students?cursor=broken"),
  ]);
  expect(rejected.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM audit").first("n")).toBe(0);
});
