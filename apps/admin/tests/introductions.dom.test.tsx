import { forgetAnswers } from "@bubblychinese/portal-ui";
import type { Introductions } from "@bubblychinese/contracts";
import { render, screen, waitFor, within } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IntroductionLookUp } from "../src/components/Introductions";
import { LessonDetail } from "../src/components/LessonDetail";
import { StudentDetail } from "../src/components/StudentDetail";
import { StudentList } from "../src/components/StudentList";
import {
  change,
  closeOffice,
  expectAccessible,
  json,
  LESSON,
  lesson,
  openOffice,
  press,
  requests,
  routes,
  sentTo,
  status,
  trial,
  TUESDAY,
  type,
} from "./office";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const LOOK = "POST /api/v1/admin/introductions";
const SET = "PATCH /api/v1/admin/introductions";
const free = { state: "free", lesson: null } as const;
const ahead = { state: "booked", lesson: { id: "l-7", startsAt: TUESDAY } } as const;
const uses = (more: Partial<Introductions> = {}): Introductions => ({
  call: free,
  trial: free,
  matches: [],
  ...more,
});
beforeEach(() => {
  openOffice();
  routes.set(LOOK, json(uses()));
});
afterEach(() => {
  closeOffice();
});
const row = async (name: string) => within(await screen.findByRole("group", { name }));

test("Ines sees what an address has used and allows another one", async () => {
  routes.set(LOOK, json(uses({ call: { ...ahead, state: "used" } })));
  const { container } = render(() => <IntroductionLookUp />);
  type("Email", " Tom@example.test ");
  await press("Look up");
  const call = await row("Free call");
  expect(call.getByRole("status")).toHaveTextContent("Used");
  expect(call.getByRole("link")).toHaveAttribute("href", "/lessons/l-7");
  expect((await row("Trial lesson")).getByRole("status")).toHaveTextContent("Not used yet");
  expect(sentTo(LOOK)[0]?.body).toEqual({ email: "Tom@example.test" });
  await expectAccessible(container);
  routes.set(SET, json(uses()));
  await press("Allow another free call");
  await waitFor(() => {
    expect(call.getByRole("status")).toHaveTextContent("Not used yet");
  });
  expect(sentTo(SET)[0]?.body).toEqual({ email: "Tom@example.test", kind: "call", used: false });
  // The button that was pressed still has the focus and now does the opposite.
  screen.getByRole("button", { name: "Mark the free call as used" });
  // Addresses don't end up in logs.
  expect(requests.map(({ route, query }) => route + query.toString()).join()).not.toContain("tom");
});

test("Ines marks someone who came before the platform", async () => {
  render(() => <IntroductionLookUp />);
  type("Email", "old@example.test");
  await press("Look up");
  routes.set(SET, status(503));
  await press("Mark the trial lesson as used");
  expect(await screen.findByRole("alert")).toBeVisible();
  routes.set(SET, json(uses({ trial: { state: "used", lesson: null } })));
  await press("Mark the trial lesson as used");
  await waitFor(async () => {
    expect((await row("Trial lesson")).getByRole("status")).toHaveTextContent("Used");
  });
  const [first, second] = sentTo(SET);
  expect(second).toEqual(first);
  expect(first?.body).toEqual({ email: "old@example.test", kind: "trial", used: true });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a booking that is ahead has to be cancelled first", async () => {
  routes.set(LOOK, json(uses({ call: ahead })));
  render(() => <IntroductionLookUp />);
  type("Email", "tom@example.test");
  await press("Look up");
  const call = await row("Free call");
  expect(call.getByRole("status")).toHaveTextContent("Booked. Cancel it to allow another one.");
  expect(call.queryByRole("button")).toBeNull();
  expect(call.getByRole("link")).toHaveAttribute("href", "/lessons/l-7");
});

test("if someone books at that moment, the page shows it", async () => {
  routes.set(LOOK, json(uses({ call: { state: "used", lesson: null } })));
  render(() => <IntroductionLookUp />);
  type("Email", "tom@example.test");
  await press("Look up");
  await row("Free call");
  routes.set(SET, status(409));
  routes.set(LOOK, json(uses({ call: ahead })));
  await press("Allow another free call");
  const notice = await screen.findByText(/changed in the meantime/u);
  await waitFor(() => {
    expect(notice.closest("[tabindex]")).toHaveFocus();
  });
  expect((await row("Free call")).getByRole("status")).toHaveTextContent("Booked");
});

test("looking up the same address again shows how it stands now", async () => {
  render(() => <IntroductionLookUp />);
  type("Email", "tom@example.test");
  await press("Look up");
  expect((await row("Free call")).getByRole("status")).toHaveTextContent("Not used yet");
  routes.set(LOOK, json(uses({ call: ahead })));
  await press("Look up");
  await waitFor(async () => {
    expect((await row("Free call")).getByRole("status")).toHaveTextContent("Booked");
  });
  expect(sentTo(LOOK)).toHaveLength(2);
});

test("an address that isn't complete is not looked up", async () => {
  render(() => <IntroductionLookUp />);
  type("Email", "tom");
  await press("Look up");
  expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(/complete email address/u);
  expect(sentTo(LOOK)).toEqual([]);
});

test("a student's page and the list of students show it", async () => {
  routes.set(
    "GET /api/v1/admin/students/s-lena",
    json({
      id: "s-lena",
      name: "Lena Vogt",
      email: "lena@example.test",
      status: "active",
      enforceCredits: true,
    }),
  );
  // Her own page doesn't point to herself.
  const matches = [{ id: "s-lena", name: "Lena Vogt", status: "active" as const }];
  routes.set(LOOK, json(uses({ matches })));
  const { unmount } = render(() => <StudentDetail id="s-lena" />);
  await row("Free call");
  expect(sentTo(LOOK)[0]?.body).toEqual({ email: "lena@example.test" });
  expect(screen.queryByText(/uses this email address/u)).toBeNull();
  unmount();
  render(() => <StudentList />);
  expect(await screen.findByRole("region", { name: "Free calls and trial lessons" })).toBeVisible();
});

test("Ines sees which student uses the address of a visitor", async () => {
  const matches = [{ id: "s-tom", name: "Tom Weber", status: "active" as const }];
  routes.set(LESSON, json(trial({ id: "l-1" })));
  routes.set(LOOK, json(uses({ matches })));
  const { container } = render(() => <LessonDetail id="l-1" />);
  const link = await screen.findByRole("link", { name: "Tom Weber" });
  expect(link).toHaveAttribute("href", "/students/s-tom");
  expect(link.closest("p")).toHaveTextContent("Your student Tom Weber uses this email address.");
  await expectAccessible(container);
});

test("a visitor's lesson shows it, also after a cancellation, and a student's doesn't", async () => {
  const visit = trial({ id: "l-1" });
  routes.set(LESSON, json(visit));
  routes.set(LOOK, json(uses({ trial: { state: "booked", lesson: { id: "l-1", startsAt: 0 } } })));
  const { unmount } = render(() => <LessonDetail id="l-1" />);
  expect((await row("Trial lesson")).getByRole("status")).toHaveTextContent("Booked");
  expect((await row("Trial lesson")).queryByRole("link")).toBeNull();
  expect(sentTo(LOOK)[0]?.body).toEqual({ email: "tom@example.test" });
  const cancelled = { ...visit, state: "cancelled", outstanding: false };
  routes.set(LESSON, json(cancelled));
  routes.set(change("cancel"), json(cancelled));
  routes.set(LOOK, json(uses()));
  await press("Cancel lesson");
  type(/^Reason/u, "Ill");
  await press("Cancel the lesson");
  await waitFor(async () => {
    expect((await row("Trial lesson")).getByRole("status")).toHaveTextContent("Not used yet");
  });
  unmount();
  forgetAnswers();
  const asked = sentTo(LOOK).length;
  routes.set(LESSON, json(lesson()));
  render(() => <LessonDetail id="l-1" />);
  await screen.findByText("lena@example.test");
  expect(sentTo(LOOK)).toHaveLength(asked);
});
