import type { Me } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { listStudents } from "../src/directory";
import { academy } from "./academy";

test("assignment removed between pages", async () => {
  const { f, ines, li } = await academy();
  const teacher: Me = {
    userId: "li",
    portal: "admin",
    roles: ["teacher"],
    studentId: null,
    teacherId: "t-li",
  };
  expect((await ines("/staff/students/s-mei/teachers/t-li", "PUT")).status).toBe(204);
  expect((await ines("/staff/students/s-tom/teachers/t-li", "PUT")).status).toBe(204);
  const before = await listStudents(f.db, teacher, null, 1);
  expect(before.total).toBe(2);
  expect(before.next).not.toBeNull();
  expect((await ines("/staff/students/s-tom/teachers/t-li", "DELETE")).status).toBe(204);
  const after = await listStudents(f.db, teacher, before.next, 1);
  expect(after.items.map((student) => student.id)).not.toContain("s-tom");
  expect(after.total).toBe(before.total - 1);
  expect((await li("/staff/students/s-tom")).status).toBe(404);
  expect(await (await li("/staff/students/s-mei")).json()).toEqual({ id: "s-mei", name: "Test" });
  const history = await f.db.prepare("SELECT count(*) AS n FROM assignments").first("n");
  expect(history).toBe(2);
});

test("teachers cannot administer and members see only themselves", async () => {
  const { mei, li } = await academy();
  const denied = await Promise.all([
    li("/staff/contacts"),
    li("/staff/contacts", "POST", { name: "Ana", email: "ana@example.test" }),
    li("/staff/students", "POST", { name: "Ana", email: "ana@example.test" }),
    li("/staff/students/s-mei", "PATCH", { name: "X", reason: "test" }),
    li("/staff/students/s-mei/teachers/t-li", "PUT"),
    mei("/staff/students"),
  ]);
  expect(denied.map((response) => response.status)).toEqual([403, 403, 403, 403, 403, 403]);
  expect(await (await mei("/member/profile?id=s-tom")).json()).toMatchObject({ id: "s-mei" });
});

test("contacts sharing an address stay separate and retries create one", async () => {
  const { f, ines } = await academy();
  const ana = { name: "Ana", email: "Ana@Example.test" };
  const [first, retry] = await Promise.all([
    ines("/staff/contacts", "POST", ana, "same-key-1"),
    ines("/staff/contacts", "POST", ana, "same-key-1"),
  ]);
  expect(first.status).toBe(200);
  expect(await retry.json()).toEqual(await first.json());
  expect((await ines("/staff/contacts", "POST", ana, "other-key-1")).status).toBe(200);
  const reused = await ines("/staff/contacts", "POST", { ...ana, name: "Bo" }, "same-key-1");
  expect(reused.status).toBe(409);
  const found: unknown = await (await ines("/staff/contacts?search=ana@example")).json();
  expect(found).toHaveLength(2);
  expect(await f.db.prepare("SELECT count(*) AS n FROM audit").first("n")).toBe(2);
});

test("suspension ends access and restoring returns the earlier state", async () => {
  const { mei, ines } = await academy();
  expect((await mei("/member/profile")).status).toBe(200);
  const suspend = { suspended: true, reason: "Asked to pause" };
  const suspended = await ines("/staff/students/s-mei", "PATCH", suspend);
  expect(await suspended.json()).toMatchObject({ status: "suspended" });
  expect((await mei("/member/profile")).status).toBe(401);
  const restore = { suspended: false, reason: "Returned" };
  const [active, pending] = await Promise.all([
    ines("/staff/students/s-mei", "PATCH", restore),
    ines("/staff/students/s-tom", "PATCH", restore),
  ]);
  expect(await active.json()).toMatchObject({ status: "active", enforceCredits: true });
  expect(await pending.json()).toMatchObject({ status: "pending" });
});

test("invalid input is rejected before anything is written", async () => {
  const { f, ines } = await academy();
  const rejected = await Promise.all([
    ines("/staff/contacts", "POST", { name: "Ana", email: "not an address" }),
    ines("/staff/contacts", "POST", { name: " ", email: "ana@example.test" }),
    ines("/staff/contacts", "POST", { name: "Ana", email: "ana@example.test" }, "short"),
    ines("/staff/students/s-mei", "PATCH", { suspended: true }),
    ines("/staff/students?cursor=broken"),
  ]);
  expect(rejected.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM audit").first("n")).toBe(0);
});
