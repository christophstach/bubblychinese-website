import { go } from "@bubblychinese/portal/navigation";
import { render, screen, waitFor, within } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Today } from "../src/components/Today";
import {
  change,
  clipboard,
  closeOffice,
  DAY,
  entry,
  expectAccessible,
  HOUR,
  json,
  later,
  lesson,
  NOW,
  openOffice,
  ORDERS,
  owed,
  press,
  resolve,
  returnToTab,
  routes,
  sent,
  sentTo,
  shown,
  status,
  today,
  TODAY,
  trial,
  TUESDAY,
} from "./office";

vi.mock("@bubblychinese/portal/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));
beforeEach(openOffice);
afterEach(closeOffice);

const show = () =>
  render(() => (
    <main id="main-content" tabindex={-1}>
      <Today />
    </main>
  ));
const group = async (name: string) => within(await screen.findByRole("region", { name }));
const order = {
  id: "o-1",
  reference: "BCA-1",
  name: "Bo",
  lessons: 10,
  amountCents: 40_000,
  state: "pending",
  createdAt: 0,
};
const begun = (id: string, hours: number, name: string) =>
  lesson({ id, startsAt: NOW - hours * HOUR, name });

test("with nothing to do, the page says so and shows no empty group", async () => {
  const { container } = show();
  expect(await screen.findByText(/nothing is waiting for you/u)).toBeVisible();
  expect(screen.queryAllByRole("region")).toEqual([]);
  expect(screen.queryByText(/No more emails/u)).toBeNull();
  await expectAccessible(container);
});

test("when no more emails go out, the page says what Ines can do", async () => {
  routes.set(TODAY, json(today({ emailsUsedUp: true })));
  const { container } = show();
  const text = await screen.findByText(/No more emails go out today/u);
  const notice = text.closest<HTMLElement>('[role="status"]');
  expect(notice).toHaveTextContent(
    "No more emails go out today. Waiting invitations are sent tomorrow. Password links that run out before then aren’t sent. To let someone in now, open them under Students, make a new link and copy it.",
  );
  const link = within(notice ?? container).getByRole("link", { name: "Students" });
  expect(link).toHaveAttribute("href", "/students");
  expect(link).toHaveAttribute("id", "today-emails-students");
  // The orders have arrived by now, so nothing else could keep the empty page from saying so.
  await later(100);
  expect(sentTo(ORDERS)).toHaveLength(1);
  expect(screen.queryByText(/nothing is waiting for you/u)).toBeNull();
  await expectAccessible(container);
});

test("a broken link to Zoom is the first thing Ines reads", async () => {
  routes.set(TODAY, json(today({ zoomBroken: true })));
  const { container } = show();
  const notice = await screen.findByRole("alert");
  expect(notice).toHaveTextContent(
    "Zoom has refused the access, so nobody can book. Under Hours, link Zoom again or choose the shared link.",
  );
  expect(within(notice).getByRole("link", { name: "Hours" })).toHaveAttribute("href", "/hours");
  await later(100);
  expect(sentTo(ORDERS)).toHaveLength(1);
  expect(screen.queryByText(/nothing is waiting for you/u)).toBeNull();
  await expectAccessible(container);
});

test("the page doesn't claim that nothing waits while it can't tell", async () => {
  routes.set(ORDERS, status(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t load/u);
  expect(screen.queryByText(/nothing is waiting for you/u)).toBeNull();
  routes.set(ORDERS, json([order]));
  await press("Try again");
  expect(await screen.findByRole("link", { name: "1 order is waiting for payment" })).toBeVisible();
});

test("a first load that failed and then works says nothing about changes", async () => {
  routes.set(TODAY, status(503));
  show();
  const again = await screen.findByRole("button", { name: "Try again" });
  routes.set(TODAY, json(today({ lessons: shown(lesson({ id: "l-today" })) })));
  again.focus();
  await press("Try again");
  await group("Today’s lessons");
  await waitFor(() => {
    expect(document.querySelector("#main-content")).toHaveFocus();
  });
  expect(screen.queryByText(/changed in the meantime/u)).toBeNull();
});

test("each group shows who and when in the teaching timezone, wherever the device is", async () => {
  routes.set(
    TODAY,
    json(
      today({
        lessons: shown(lesson({ id: "l-today", startsAt: NOW + HOUR })),
        toMark: shown(begun("l-old", 24, "Ana Silva")),
        unpaidTrials: shown(trial()),
        outstanding: shown(owed({ id: "l-owed", name: "Bo Chen" })),
        suspended: shown(lesson({ id: "l-max", name: "Max Roth", suspended: true })),
        attention: shown(entry()),
      }),
    ),
  );
  routes.set(
    ORDERS,
    json([order, { ...order, id: "o-2" }, { ...order, id: "o-3", state: "paid" }]),
  );
  const { container } = show();
  const lessons = await group("Today’s lessons");
  expect(lessons.getByRole("link", { name: /Lena Vogt.*17:00–17:50/u })).toHaveAttribute(
    "href",
    "/lessons/l-today",
  );
  expect(lessons.getByRole("link", { name: /Open Zoom/u })).toHaveAttribute(
    "href",
    "https://zoom.example.test/j/1",
  );
  expect(screen.getByText(/Taipei time/u)).toBeVisible();
  expect((await group("Lessons to mark")).getByRole("link")).toHaveTextContent(
    /Ana Silva.*Sunday 3 January 2027, 16:00/u,
  );
  expect(
    (await group("Unpaid trial lessons")).getByRole("link", { name: /Tom Weber/u }),
  ).toBeVisible();
  expect(
    (await group("Lessons without payment")).getByRole("link", { name: /Bo Chen/u }),
  ).toBeVisible();
  expect((await group("Lessons of suspended students")).getByRole("link")).toHaveTextContent(
    /Max Roth/u,
  );
  expect(await group("Needs your attention")).toBeTruthy();
  expect(screen.getByRole("link", { name: "2 orders are waiting for payment" })).toBeVisible();
  await expectAccessible(container);
});

test("a list that was cut says so and where the rest is", async () => {
  routes.set(
    TODAY,
    json(
      today({
        toMark: { items: [begun("a", 24, "Ana Silva")], more: true },
        suspended: { items: [lesson({ suspended: true })], more: true },
      }),
    ),
  );
  show();
  expect((await group("Lessons to mark")).getByText(/more.*once these are marked/u)).toBeVisible();
  expect(
    (await group("Lessons of suspended students")).getByRole("link", { name: "all lessons" }),
  ).toHaveAttribute("href", "/lessons");
});

test("one press marks a lesson, and the row stays so that it can be corrected", async () => {
  const first = begun("a", 26, "Ana Silva");
  routes.set(TODAY, json(today({ toMark: shown(first, begun("b", 24, "Bo Chen")) })));
  routes.set(change("mark", "a"), ({ body }) => {
    routes.set(TODAY, json(today({ toMark: shown(begun("b", 24, "Bo Chen")) })));
    return Response.json(Object.assign({ ...first }, body));
  });
  show();
  const button = await screen.findByRole("button", { name: /^Attended.*Ana Silva/u });
  button.focus();
  await press(/^Attended.*Ana Silva/u);
  await waitFor(() => {
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
  await later(50);
  expect(button).toHaveFocus();
  expect(screen.getByRole("link", { name: /Bo Chen/u })).toBeVisible();
  expect(sent(change("mark", "a")).body).toEqual({ outcome: "attended" });
  await press(/^Missed.*Ana Silva/u);
  await waitFor(() => {
    expect(button).toHaveAttribute("aria-pressed", "false");
  });
  expect(sent(change("mark", "a"), 1).body).toEqual({ outcome: "missed" });
  expect(sent(change("mark", "a"), 1).key).not.toBe(sent(change("mark", "a")).key);
  // Pressing the present result again asks for nothing.
  await press(/^Missed.*Ana Silva/u);
  await later(20);
  expect(sentTo(change("mark", "a"))).toHaveLength(2);
});

test("a mark without an answer is tried again with the same key", async () => {
  const first = begun("a", 26, "Ana Silva");
  routes.set(TODAY, json(today({ toMark: shown(first) })));
  routes.set(change("mark", "a"), status(503));
  show();
  await press(/^Attended/u);
  expect(await screen.findByRole("alert")).toHaveTextContent(/Press it again/u);
  routes.set(change("mark", "a"), json({ ...first, outcome: "attended" }));
  await press(/^Attended/u);
  await waitFor(() => {
    expect(screen.queryByRole("alert")).toBeNull();
  });
  expect(sent(change("mark", "a"), 1).key).toBe(sent(change("mark", "a")).key);
});

test("Ines copies the payment message of a trial, in the visitor's own time", async () => {
  routes.set(TODAY, json(today({ unpaidTrials: shown(trial()) })));
  const copied = clipboard();
  show();
  await press(/^Copy payment message/u);
  expect(await screen.findByText(/^Copied/u)).toBeVisible();
  for (const part of [
    "Hi Tom Weber,",
    "US$20",
    "Tuesday 12 January 2027, 10:00–10:50 (Berlin time)",
    "Please pay with Wise:\nWise tag: @ines-test",
  ])
    expect(copied[0]).toContain(part);
  expect(screen.getByLabelText("Message for tom@example.test")).toHaveValue(copied[0]);
});

test("without payment details there is nothing to copy but a place to enter them", async () => {
  routes.set(TODAY, json(today({ unpaidTrials: shown(trial({ instructions: " " })) })));
  show();
  expect(await screen.findByRole("link", { name: "Enter your payment details" })).toHaveAttribute(
    "href",
    "/academy",
  );
  expect(screen.queryByRole("button", { name: /Copy/u })).toBeNull();
});

test("a failed booking shows the address and a message, then leaves the list", async () => {
  const name = "Lena <img src=x onerror=alert(1)>";
  const first = entry({ lesson: lesson({ state: "failed", covered: null, name }) });
  const second = entry({
    id: "a-2",
    kind: "declined",
    lesson: lesson({ id: "l-2", name: "Bo Chen", email: "bo@example.test" }),
  });
  routes.set(TODAY, json(today({ attention: shown(first, second) })));
  routes.set(resolve(), () => {
    routes.set(TODAY, json(today({ attention: shown(second) })));
    return Response.json({ resolved: true });
  });
  const copied = clipboard();
  const { container } = show();
  const list = await group("Needs your attention");
  expect(list.getByText("lena@example.test")).toBeVisible();
  expect(container.querySelector("img")).toBeNull();
  expect(list.queryByText("Words of the API")).toBeNull();
  await press("Copy message");
  await screen.findByText(/^Copied/u);
  expect(copied[0]).toContain("Hi " + name + ",");
  expect(copied[0]).toContain("Tuesday 12 January 2027, 10:00–10:50 (Berlin time)");
  expect(copied[0]).toMatch(/isn’t booked/u);
  await expectAccessible(container);
  const done = screen.getByRole("button", { name: "I’ve told the student" });
  done.focus();
  await press("I’ve told the student");
  await waitFor(() => {
    expect(list.getAllByRole("heading", { level: 3 })).toHaveLength(1);
  });
  expect(sent(resolve()).body).toEqual({ doubt: null });
  // The pressed button is gone, so the focus goes on to the next entry.
  expect(list.getByRole("heading", { level: 3 })).toHaveFocus();
});

test("after the last entry the focus stays on the page", async () => {
  routes.set(TODAY, json(today({ attention: shown(entry()) })));
  routes.set(resolve(), () => {
    routes.set(TODAY, json(today()));
    return Response.json({ resolved: true });
  });
  show();
  (await screen.findByRole("button", { name: "I’ve told the student" })).focus();
  await press("I’ve told the student");
  expect(await screen.findByText(/nothing is waiting for you/u)).toBeVisible();
  expect(document.querySelector("#main-content")).toHaveFocus();
});

test.each([
  ["failed-move", "I’ve told the student"],
  ["paid-cancellation", "The payment is sorted out"],
  ["overlap", "I’ve seen it"],
  ["declined", "I’ve seen it"],
  ["moved-in-google", "Both show the same time now"],
  ["deleted-in-google", "It’s sorted out"],
  ["calendar-unreachable", "Check again"],
  ["unclear-event", "The link is in the event now"],
] as const)("%s is closed with “%s”", async (kind, label) => {
  const about = kind === "calendar-unreachable" ? null : lesson();
  routes.set(TODAY, json(today({ attention: shown(entry({ kind, lesson: about })) })));
  routes.set(resolve(), json({ resolved: true }));
  const { container } = show();
  await screen.findByRole("button", { name: label });
  await expectAccessible(container);
  await press(label);
  await waitFor(() => {
    expect(sent(resolve()).body).toEqual({ doubt: null });
  });
});

test("a problem that is still there says so, and the entry stays", async () => {
  const moved = entry({ kind: "moved-in-google", lesson: lesson() });
  routes.set(TODAY, json(today({ attention: shown(moved) })));
  routes.set(resolve(), status(409));
  show();
  await press("Both show the same time now");
  expect(await screen.findByRole("alert")).toHaveTextContent(/still shows something else/u);
  routes.set(resolve(), status(503));
  await press("Both show the same time now");
  await waitFor(() => {
    expect(screen.getByRole("alert")).toHaveTextContent(/didn’t answer/u);
  });
});

const BOTH: ("done" | "undone")[] = ["done", "undone"];
const doubt = (
  kind: "create" | "move" | "cancel" | "rest" | "zoom",
  ...answers: ("done" | "undone")[]
) => ({
  job: "j-1",
  kind,
  movingTo: kind === "move" ? TUESDAY + DAY : null,
  answers: answers.length > 0 ? answers : BOTH,
});
const unclear = (...doubts: ReturnType<typeof doubt>[]) =>
  entry({ kind: "unclear-event", lesson: lesson({ state: "holding" }), doubts });

test.each([
  [
    "create",
    /Is Lena Vogt’s lesson.*Tuesday 12 January 2027, 17:00.*in your Google Calendar/u,
    "Yes, it’s there",
    "No, it isn’t",
  ],
  [
    "move",
    /Which time does your Google Calendar show/u,
    "The new one: Wednesday 13 January 2027, 17:00",
    "The old one: Tuesday 12 January 2027, 17:00",
  ],
  ["rest", /show only the new times/u, "Only the new times", "Only the old times"],
  ["zoom", /your current Zoom link/u, "Yes, it’s there", "No, it isn’t"],
] as const)("an unclear %s asks what the calendar shows", async (kind, question, done, undone) => {
  routes.set(TODAY, json(today({ attention: shown(unclear(doubt(kind))) })));
  routes.set(resolve(), json({ resolved: true }));
  const { container } = show();
  expect(await screen.findByText(question)).toBeVisible();
  expect(screen.queryByText("Words of the API")).toBeNull();
  // What an answer does is said before it is given.
  for (const name of [done, undone])
    expect(screen.getByRole("button", { name })).toHaveAccessibleDescription(/\w{3}/u);
  await expectAccessible(container);
  await press(undone);
  await waitFor(() => {
    expect(sent(resolve()).body).toEqual({ doubt: { job: "j-1", answer: "undone" } });
  });
});

test("only possible answers are offered", async () => {
  routes.set(
    TODAY,
    json(
      today({
        attention: shown(
          { ...unclear(doubt("cancel", "done")), id: "a-1" },
          { ...unclear(doubt("create", "undone")), id: "a-2" },
        ),
      }),
    ),
  );
  show();
  expect(await screen.findByText(/stays cancelled/u)).toBeVisible();
  expect(
    (await group("Needs your attention"))
      .getAllByRole("button")
      .map(({ textContent }) => textContent),
  ).toEqual(["Yes, it’s gone", "It isn’t in my calendar"]);
});

test("half a series has to be put in order first", async () => {
  const series = unclear(doubt("create"));
  routes.set(
    TODAY,
    json(today({ attention: shown({ ...series, lesson: lesson({ seriesId: "x" }) }) })),
  );
  show();
  expect(await screen.findByText(/only some.*put your calendar in order first/iu)).toBeVisible();
});

test("an entry with a second question stays and shows it", async () => {
  const both = unclear(doubt("move"), { ...doubt("zoom"), job: "j-2" });
  routes.set(TODAY, json(today({ attention: shown(both) })));
  routes.set(resolve(), () => {
    routes.set(TODAY, json(today({ attention: shown(unclear({ ...doubt("zoom"), job: "j-2" })) })));
    return Response.json({ resolved: false });
  });
  show();
  const button = await screen.findByRole("button", { name: /^The new one/u });
  button.focus();
  await press(/^The new one/u);
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: /^The new one/u })).toBeNull();
  });
  expect(screen.getByText(/your current Zoom link/u)).toBeVisible();
  expect(screen.getByRole("heading", { level: 3 })).toHaveFocus();
});

test("a returning tab reloads without closing a message or taking the focus", async () => {
  routes.set(TODAY, json(today({ unpaidTrials: shown(trial()) })));
  clipboard();
  show();
  await press(/^Copy payment message/u);
  const field = await screen.findByLabelText("Message for tom@example.test");
  field.focus();
  routes.set(
    TODAY,
    json(today({ unpaidTrials: shown(trial(), trial({ id: "t-2", name: "Eva" })) })),
  );
  await returnToTab();
  expect(await screen.findByRole("link", { name: /Eva/u })).toBeVisible();
  expect(field).toHaveFocus();
});

test("a lesson that is being confirmed is looked at again, an unclear one isn't", async () => {
  const waiting = lesson({ state: "holding", startsAt: NOW + HOUR, zoomUrl: null });
  routes.set(TODAY, json(today({ lessons: shown(waiting) })));
  const { unmount } = show();
  expect(await screen.findByText("Being confirmed")).toBeVisible();
  routes.set(TODAY, json(today({ lessons: shown(lesson({ startsAt: NOW + HOUR })) })));
  await later(11_000);
  expect(await screen.findByText("Booked")).toBeVisible();
  unmount();
  routes.set(
    TODAY,
    json(today({ lessons: shown(waiting), attention: shown(unclear(doubt("create"))) })),
  );
  show();
  await screen.findByText("Being confirmed");
  const before = sentTo(TODAY).length;
  await later(30_000);
  expect(sentTo(TODAY)).toHaveLength(before);
});

test("the end of the session leads to the sign-in page", async () => {
  routes.set(TODAY, json(today({ toMark: shown(begun("a", 26, "Ana Silva")) })));
  routes.set(change("mark", "a"), status(401));
  show();
  await press(/^Attended/u);
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
});

const changed = async () => {
  const told = await screen.findByText(/page shows how it stands now/u);
  expect(told.closest("li")).toBeNull();
  await waitFor(() => {
    expect(told.closest("[tabindex]")).toHaveFocus();
  });
  return told;
};

test("a refused answer whose entry is gone says so and keeps the focus", async () => {
  const other = entry({ id: "a-2", kind: "overlap", lesson: lesson({ id: "l-2" }) });
  routes.set(TODAY, json(today({ attention: shown(unclear(doubt("create")), other) })));
  routes.set(resolve(), () => {
    routes.set(TODAY, json(today({ attention: shown(other) })));
    return new Response(null, { status: 409 });
  });
  const { container } = show();
  (await screen.findByRole("button", { name: "Yes, it’s there" })).focus();
  await press("Yes, it’s there");
  expect(await changed()).toHaveTextContent(/wasn’t saved/u);
  await expectAccessible(container);
  // The message goes with the next answer.
  routes.set(resolve("a-2"), json({ resolved: true }));
  await press("I’ve seen it");
  await waitFor(() => {
    expect(screen.queryByText(/page shows how it stands now/u)).toBeNull();
  });
});

test("a refused mark whose row is gone says so and keeps the focus", async () => {
  routes.set(TODAY, json(today({ toMark: shown(begun("a", 26, "Ana Silva")) })));
  routes.set(change("mark", "a"), () => {
    routes.set(TODAY, json(today()));
    return new Response(null, { status: 409 });
  });
  show();
  (await screen.findByRole("button", { name: /^Attended/u })).focus();
  await press(/^Attended/u);
  expect(await changed()).toHaveTextContent(/wasn’t saved/u);
});

test("a refusal is explained even if the focus isn't in the row", async () => {
  routes.set(TODAY, json(today({ toMark: shown(begun("a", 26, "Ana Silva")) })));
  routes.set(change("mark", "a"), () => {
    routes.set(TODAY, json(today()));
    return new Response(null, { status: 409 });
  });
  show();
  // Safari doesn't focus a button that is clicked.
  await press(/^Attended/u);
  expect(await changed()).toBeVisible();
});

test("a returning tab that takes the focused row or link away says so", async () => {
  routes.set(TODAY, json(today({ outstanding: shown(owed()) })));
  routes.set(ORDERS, json([order]));
  show();
  (await screen.findByRole("link", { name: /Lena Vogt/u })).focus();
  const link = await screen.findByRole("link", { name: "1 order is waiting for payment" });
  routes.set(TODAY, json(today()));
  await returnToTab();
  expect(await changed()).not.toHaveTextContent(/wasn’t saved/u);
  link.focus();
  // The orders arrive after everything else.
  routes.set(
    ORDERS,
    () =>
      new Promise<Response>((answer) => {
        setTimeout(() => {
          answer(Response.json([]));
        }, 10);
      }),
  );
  await returnToTab();
  await changed();
});

test("a row that only loses its focused part keeps the focus", async () => {
  const now = lesson({ startsAt: NOW + HOUR });
  routes.set(TODAY, json(today({ lessons: shown(now) })));
  show();
  (await screen.findByRole("link", { name: /Open Zoom/u })).focus();
  routes.set(TODAY, json(today({ lessons: shown({ ...now, zoomUrl: null }) })));
  await returnToTab();
  await waitFor(() => {
    expect(screen.getByRole("link", { name: /Lena Vogt/u })).toHaveFocus();
  });
  expect(screen.queryByText(/page shows how it stands now/u)).toBeNull();
});

test("a used up lesson that was paid isn't said to need an agreement", async () => {
  const about = lesson({ state: "cancelled", outcome: "late", covered: "payment" });
  routes.set(
    TODAY,
    json(today({ attention: shown(entry({ kind: "paid-cancellation", lesson: about })) })),
  );
  show();
  expect(await screen.findByText(/payment usually stays with you/u)).toBeVisible();
  expect(screen.queryByText(/Settle the money together/u)).toBeNull();
});

test.each(["create", "move", "cancel", "rest", "zoom"] as const)(
  "an unclear %s without a known lesson can still be answered",
  async (kind) => {
    routes.set(TODAY, json(today({ attention: shown({ ...unclear(doubt(kind)), lesson: null }) })));
    routes.set(resolve(), json({ resolved: true }));
    const { container } = show();
    expect(await screen.findByText(/don’t know which lesson/u)).toBeVisible();
    await expectAccessible(container);
    const [first] = (await group("Needs your attention")).getAllByRole("button");
    await press(first?.textContent ?? "");
    await waitFor(() => {
      expect(sent(resolve()).body).toEqual({ doubt: { job: "j-1", answer: "done" } });
    });
  },
);

test("every control has an ID of its own", async () => {
  const items = shown(
    unclear(doubt("create"), { ...doubt("zoom"), job: "j-2" }),
    entry({ id: "a-2" }),
  );
  routes.set(TODAY, json(today({ attention: items, unpaidTrials: shown(trial()) })));
  const { container } = show();
  await screen.findByRole("button", { name: "Copy message" });
  const ids = [...container.querySelectorAll("a, button")].map(({ id }) => id);
  expect(ids).not.toContain("");
  const all = [...container.querySelectorAll("[id]")].map(({ id }) => id);
  expect(new Set(all).size).toBe(all.length);
});

test("moved-in-google and overlap entries show formatted times in the teaching timezone and ignore HTML", async () => {
  const moved = entry({
    id: "a-moved",
    kind: "moved-in-google",
    lesson: lesson(),
    details: "Google Calendar shows 2027-01-12T10:00:00.000Z–2027-01-12T10:50:00.000Z instead.",
  });
  const overlapping = entry({
    id: "a-overlap",
    kind: "overlap",
    lesson: lesson({ id: "l-2" }),
    details: "Another event overlaps (2027-01-12T09:30:00.000Z–2027-01-12T10:15:00.000Z).",
  });
  const allDay = entry({
    id: "a-allday",
    kind: "overlap",
    lesson: lesson({ id: "l-3" }),
    details: "Another event overlaps (all day on 2027-01-12).",
  });
  const untrusted = entry({
    id: "a-html",
    kind: "overlap",
    lesson: lesson({ id: "l-4" }),
    details: "<img src=x onerror=alert(1)>",
  });
  routes.set(TODAY, json(today({ attention: shown(moved, overlapping, allDay, untrusted) })));
  const { container } = show();
  expect(
    await screen.findByText(/Tuesday 12 January 2027, 18:00–18:50.*Move the lesson here/u),
  ).toBeVisible();
  expect(
    screen.getByText(/Tuesday 12 January 2027, 17:30–18:15.*within 15 minutes/u),
  ).toBeVisible();
  expect(screen.getByText(/all day on Tuesday 12 January 2027.*within 15 minutes/u)).toBeVisible();
  expect(container.querySelector("img")).toBeNull();
  await expectAccessible(container);
});

const expiring = (name: string, lessons: number, lastDay: string) => ({
  studentId: "s-" + name,
  name,
  lessons,
  lastDay,
});

test("lessons that expire soon name the student, how many and when", async () => {
  const items = [expiring("Ana", 1, "2027-01-04"), expiring("Bo", 3, "2027-01-18")];
  routes.set(TODAY, json(today({ expiring: shown(...items) })));
  const { container } = show();
  const list = await group("Lessons that expire soon");
  expect(list.getByRole("link", { name: "Ana" })).toHaveAttribute("href", "/students/s-Ana");
  expect(list.getByRole("link", { name: "Bo" })).toHaveAttribute("href", "/students/s-Bo");
  expect(list.getByText("1 lesson expires on 4 January 2027.")).toBeVisible();
  expect(list.getByText("3 lessons expire on 18 January 2027.")).toBeVisible();
  expect(list.queryByText(/There are more/u)).toBeNull();
  expect(screen.queryByText(/nothing is waiting for you/u)).toBeNull();
  await expectAccessible(container);
});

test("a cut list of expiring lessons says so, and one student can be in it twice", async () => {
  const items = [expiring("Ana", 1, "2027-01-05"), expiring("Ana", 2, "2027-01-06")];
  routes.set(TODAY, json(today({ expiring: { items, more: true } })));
  show();
  const list = await group("Lessons that expire soon");
  const names = list.getAllByRole("link", { name: "Ana" });
  expect(new Set(names.map(({ id }) => id)).size).toBe(2);
  expect(list.getByText(/There are more/u)).toBeVisible();
});
