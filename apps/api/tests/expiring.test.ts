import { expect, test } from "vitest";
import { expiringSoon } from "../src/packages";
import { classroom, office } from "./classroom";

const expiringFor = async ({ mei }: Pick<Awaited<ReturnType<typeof classroom>>, "mei">) => {
  const response = await mei("/member/expiring");
  expect(response.status).toBe(200);
  const answer: unknown = await response.json();
  return answer;
};

test("a student sees which lessons expire within two weeks, added up for each day", async () => {
  const c = await classroom();
  expect(await expiringFor(c)).toEqual([]);
  await c.pack("in-14-days", -30, 14, 3);
  await c.pack("same-day", -10, 14, 2);
  await c.pack("in-15-days", -30, 15, 4);
  await c.pack("expired", -30, -1, 5);
  await c.pack("tomorrow", -30, 1, 1);
  await c.pack("today", -30, 0, 1);
  await c.pack("toms", -30, 5, 6, "s-tom");
  // With a day's notice, today is too late.
  expect(await expiringFor(c)).toEqual([
    { lessons: 1, lastDay: c.day(0), late: true },
    { lessons: 1, lastDay: c.day(1), late: false },
    { lessons: 5, lastDay: c.day(14), late: false },
  ]);
});

test("booked lessons no longer count as expiring", async () => {
  const c = await classroom();
  await c.pack("p", -30, 5, 1);
  await c.booked(c.at(3, "10:00"));
  expect(await expiringFor(c)).toEqual([]);
});

test("the notice Ines wants decides when it is too late to book", async () => {
  const c = await classroom();
  await c.pack("today", -30, 0, 1);
  await c.pack("in-3-days", -30, 3, 1);
  await c.rules({ noticeHours: 0 });
  expect(await expiringFor(c)).toMatchObject([{ late: false }, { late: false }]);
  await c.rules({ noticeHours: 24 * 5 });
  expect(await expiringFor(c)).toMatchObject([{ late: true }, { late: true }]);
});

test("the days are counted where Ines teaches", async () => {
  const c = await office();
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  await c.pack("in-1-day", -30, 1, 1);
  await c.pack("in-15-days", -30, 15, 2);
  await c.until(c.at(0, "15:59"));
  expect(await expiringFor(c)).toEqual([{ lessons: 1, lastDay: c.day(1), late: false }]);
  // Midnight in Taipei.
  await c.until(c.at(0, "16:00"));
  expect(await expiringFor(c)).toEqual([
    { lessons: 1, lastDay: c.day(1), late: true },
    { lessons: 2, lastDay: c.day(15), late: false },
  ]);
});

test("expiring lessons are shown without a calendar, but only to members", async () => {
  const c = await classroom({ connected: false });
  await c.pack("p", -30, 5, 1);
  expect(await expiringFor(c)).toMatchObject([{ lessons: 1 }]);
  expect((await c.f.request("/api/v1/member/expiring", {}, "members")).status).toBe(401);
  expect((await c.ines("/member/expiring")).status).toBe(403);
});

test("expiringSoon groups valid lessons across unsuspended students with limit", async () => {
  const c = await office();
  await c.pack("mei-early", -30, 2, 1);
  await c.pack("mei-late", -30, 10, 3);
  await c.pack("mei-late-2", -10, 10, 2);
  await c.pack("mei-far", -30, 15, 4);
  await c.pack("mei-expired", -30, -1, 5);
  await c.pack("tom-soon", -30, 1, 2, "s-tom");
  await c.pack("mei-empty", -30, 3, 1);
  await c.booked(c.at(3, "10:00"));
  await c.run("UPDATE students SET status='suspended' WHERE id='s-tom'");
  expect(await expiringSoon(c.f.env, "UTC", 1).all()).toEqual([
    { studentId: "s-mei", name: "Test", lessons: 1, lastDay: c.day(2) },
  ]);
  expect(await expiringSoon(c.f.env, "UTC", 10).all()).toEqual([
    { studentId: "s-mei", name: "Test", lessons: 1, lastDay: c.day(2) },
    { studentId: "s-mei", name: "Test", lessons: 5, lastDay: c.day(10) },
  ]);
});
