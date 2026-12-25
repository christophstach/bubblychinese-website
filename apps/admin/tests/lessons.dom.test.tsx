import { forgetAnswers } from "@bubblychinese/portal-ui";
import type { AdminLesson } from "@bubblychinese/contracts";
import { go } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BookForStudent } from "../src/components/BookForStudent";
import { LessonDetail } from "../src/components/LessonDetail";
import { LessonOverview } from "../src/components/LessonOverview";
import { StudentDetail } from "../src/components/StudentDetail";
import {
  at,
  BOOK,
  change,
  chooseTime,
  pickStart,
  closeOffice,
  DAY,
  enterTime,
  expectAccessible,
  HOUR,
  json,
  later,
  LESSON,
  lesson,
  LESSONS,
  MINUTE,
  NOW,
  openOffice,
  owed,
  pack,
  PACKAGES,
  pick,
  press,
  requests,
  returnToTab,
  routes,
  sent,
  sentTo,
  SETTINGS,
  shown,
  status,
  TIMES,
  trial,
  TUESDAY,
  type,
  warn,
} from "./office";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));
beforeEach(openOffice);
afterEach(closeOffice);

const inMain = (page: () => ReturnType<typeof LessonDetail>) =>
  render(() => (
    <main id="main-content" tabindex={-1}>
      {page()}
    </main>
  ));
const showLesson = (as: AdminLesson = lesson()) => {
  routes.set(LESSON, json(as));
  return inMain(() => <LessonDetail id="l-1" />);
};
const showBooking = (student: string | null = "s-lena") =>
  inMain(() => <BookForStudent student={student} />);
const answersWith = (action: string, as: AdminLesson) => {
  routes.set(change(action), () => {
    routes.set(LESSON, json(as));
    return Response.json(as);
  });
};
const alertText = async () => (await screen.findByRole("alert")).textContent;

/* Booking for a student */

test("Ines books a free time for the student she came from", async () => {
  // Known from an earlier lesson.
  routes.set(LESSONS, json(shown(lesson({ timezone: "America/New_York", startsAt: NOW - DAY }))));
  routes.set(BOOK, json([lesson()]));
  const { container } = showBooking();
  await waitFor(() => {
    expect(screen.getByLabelText("Student")).toHaveValue("s-lena");
  });
  await waitFor(() => {
    expect(screen.getByLabelText("The student’s timezone")).toHaveValue("America/New_York");
  });
  expect(sent(LESSONS).query.get("student")).toBe("s-lena");
  expect(screen.getByText(/Taipei time/u)).toBeVisible();
  await press("Book lesson");
  expect(await alertText()).toBe("Choose a day and a time first.");
  await chooseTime();
  expect(screen.getByText("Tuesday 12 January 2027, 17:00–17:50")).toBeVisible();
  expect(screen.getByText(/Tuesday 12 January 2027, 04:00–04:50, New York time/u)).toBeVisible();
  await expectAccessible(container);
  await press("Book lesson");
  const done = await screen.findByText(
    /^Booked: Tuesday 12 January 2027, 17:00–17:50, Taipei time/u,
  );
  await waitFor(() => {
    expect(done.parentElement).toHaveFocus();
  });
  expect(sent(BOOK).body).toEqual({
    timezone: "America/New_York",
    weekly: null,
    starts: [TUESDAY],
    acceptedWarnings: [],
  });
  expect(sent(TIMES).query.get("kind")).toBe("lesson");
  expect(screen.getByRole("link", { name: "Open the lesson" })).toHaveAttribute(
    "href",
    "/lessons/l-1",
  );
  await expectAccessible(container);
});

test("without an earlier lesson the timezone is Ines's own and the page says so", async () => {
  routes.set(BOOK, json([lesson()]));
  showBooking();
  expect(await screen.findByText(/don’t know where Lena Vogt is/u)).toBeVisible();
  expect(screen.getByLabelText("The student’s timezone")).toHaveValue("Asia/Taipei");
  fireEvent.change(screen.getByLabelText("The student’s timezone"), {
    target: { value: "Europe/Berlin" },
  });
  flush();
  await chooseTime();
  await press("Book lesson");
  await waitFor(() => {
    expect(sent(BOOK).body).toMatchObject({ timezone: "Europe/Berlin" });
  });
});

test("a booking waits until the student's timezone is known", async () => {
  const waiting: ((answer: Response) => void)[] = [];
  const arriving = new Promise<Response>((resolve) => {
    waiting.push(resolve);
  });
  routes.set(LESSONS, () => arriving);
  routes.set(BOOK, json([lesson()]));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  await later(50);
  expect(sentTo(BOOK)).toEqual([]);
  waiting[0]?.(Response.json(shown(lesson({ timezone: "America/New_York" }))));
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  expect(sent(BOOK).body).toMatchObject({ timezone: "America/New_York" });
});

test("times that the clocks skip or show twice are told apart", async () => {
  routes.set(SETTINGS, json({ timezone: "Europe/Berlin", wise: "", paypal: "", bank: "" }));
  routes.set(BOOK, json([lesson()]));
  const { container } = showBooking();
  await enterTime("2027-03-28", "02:30");
  await press("Book lesson");
  expect(await alertText()).toMatch(/doesn’t exist on that day/u);
  await enterTime("2027-10-31", "02:30");
  await press("Book lesson");
  expect(await alertText()).toMatch(/which of the two/u);
  await expectAccessible(container);
  await pick("02:30 (GMT+1)");
  await press("Book lesson");
  await waitFor(() => {
    expect(sent(BOOK).body).toMatchObject({ starts: [at("2027-10-31T01:30Z")] });
  });
});

test("suspended students can't be chosen, and nobody is chosen without a link", async () => {
  showBooking("s-max");
  const select = await screen.findByLabelText("Student");
  expect(within(select).queryByRole("option", { name: /Max/u })).toBeNull();
  expect(select).toHaveValue("");
  await chooseTime();
  await press("Book lesson");
  expect(await alertText()).toBe("Choose a student first.");
  expect(sentTo(BOOK)).toEqual([]);
});

test("any other time is read on the clock of the teaching timezone, in five-minute steps", async () => {
  routes.set(BOOK, json([lesson({ startsAt: at("2027-01-13T15:05Z") })]));
  showBooking();
  await screen.findByLabelText("Student");
  await pick(/Enter another time/u);
  await press("Book lesson");
  expect(await alertText()).toBe("Enter a date and a time.");
  await enterTime("2027-01-13", "23:07");
  await press("Book lesson");
  expect(await alertText()).toMatch(/five-minute steps/u);
  await enterTime("2027-01-03", "10:00");
  await press("Book lesson");
  expect(await alertText()).toMatch(/already over/u);
  expect(sentTo(BOOK)).toEqual([]);
  await enterTime("2027-01-13", "23:05");
  expect(screen.getByText("Wednesday 13 January 2027, 23:05–23:55")).toBeVisible();
  await press("Book lesson");
  await waitFor(() => {
    expect(sent(BOOK).body).toMatchObject({ starts: [at("2027-01-13T15:05Z")] });
  });
});

test("every warning is shown in plain words and accepted as shown, with a new key", async () => {
  routes.set(BOOK, () => warn("outside-hours", "notice", "horizon", "appointment", "no-lesson"));
  const { container } = showBooking();
  await enterTime("2027-01-13", "23:00");
  await press("Book lesson");
  const box = await screen.findByRole("group", { name: "Please check first" });
  expect(within(box).getAllByRole("listitem")).toHaveLength(5);
  expect(box).not.toHaveTextContent(/outside-hours|no-lesson|horizon/u);
  await waitFor(() => {
    expect(box).toHaveFocus();
  });
  // A second press in the same place must not confirm.
  expect(screen.queryByRole("button", { name: "Book lesson" })).toBeNull();
  await expectAccessible(container);
  // By then something else applies, so the new list is shown again.
  routes.set(BOOK, () => warn("outside-hours", "no-lesson"));
  await press("Book anyway");
  await waitFor(() => {
    expect(
      within(screen.getByRole("group", { name: "Please check first" })).getAllByRole("listitem"),
    ).toHaveLength(2);
  });
  routes.set(BOOK, json([owed({ startsAt: at("2027-01-13T15:00Z") })]));
  await press("Book anyway");
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  const accepted = [
    [],
    ["outside-hours", "notice", "horizon", "appointment", "no-lesson"],
    ["outside-hours", "no-lesson"],
  ];
  expect(sentTo(BOOK)).toHaveLength(3);
  for (const [index, acceptedWarnings] of accepted.entries())
    expect(sent(BOOK, index).body).toMatchObject({ acceptedWarnings });
  expect(new Set(sentTo(BOOK).map(({ key }) => key)).size).toBe(3);
});

test("another time or student discards what was confirmed", async () => {
  routes.set(BOOK, () => warn("appointment"));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  await screen.findByRole("button", { name: "Book anyway" });
  await pickStart("17:05");
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
  await press("Book lesson");
  await screen.findByRole("button", { name: "Book anyway" });
  expect(sent(BOOK, 1).body).toMatchObject({ acceptedWarnings: [] });
  fireEvent.change(screen.getByLabelText("Student"), { target: { value: "s-ana" } });
  flush();
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
  // The time stays.
  expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "17:05");
});

test("warnings that arrive after the time was changed aren't shown for the new one", async () => {
  const waiting: ((answer: Response) => void)[] = [];
  routes.set(
    BOOK,
    () =>
      new Promise<Response>((resolve) => {
        waiting.push(resolve);
      }),
  );
  showBooking();
  await chooseTime();
  await press("Book lesson");
  await screen.findByRole("button", { name: "Booking…" });
  await pickStart("17:05");
  waiting[0]?.(warn("appointment"));
  expect(await screen.findByRole("button", { name: "Book lesson" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
});

test("a conflict without warnings can't be confirmed away", async () => {
  routes.set(BOOK, status(409));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  expect(await alertText()).toMatch(/15 minutes/u);
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
  // Nor can a warning without words.
  routes.set(BOOK, () => warn("appointment", "something-new"));
  await press("Book lesson");
  await later(50);
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
});

test("a lost booking is looked up, and a retry repeats the key", async () => {
  routes.set(BOOK, status(503));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  expect(await alertText()).toMatch(/isn’t booked so far/u);
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(BOOK)).toHaveLength(2);
  });
  expect(sent(BOOK, 1).key).toBe(sent(BOOK).key);
  routes.set(LESSONS, status(503));
  await press("Book lesson");
  expect(await screen.findByRole("button", { name: "Check again" })).toBeVisible();
  // Another booking must not follow one that may have been made.
  await pickStart("17:05");
  await press("Book lesson");
  await later(50);
  expect(sentTo(BOOK)).toHaveLength(3);
  routes.set(LESSONS, ({ query }) =>
    Response.json(query.get("from") === String(TUESDAY) ? shown(lesson()) : shown()),
  );
  await press("Check again");
  expect(await screen.findByText(/^Booked: Tuesday 12 January 2027, 17:00/u)).toBeVisible();
});

test("a booking that Google hasn't confirmed or refuses is told apart", async () => {
  routes.set(BOOK, json([lesson({ state: "holding" })]));
  routes.set(LESSON, json(lesson({ state: "holding" })));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByText(/^Being confirmed: Tuesday/u)).toBeVisible();
  routes.set(LESSON, json(lesson({ state: "failed", covered: null })));
  await later(11_000);
  expect(await screen.findByText(/Google Calendar didn’t take the booking/u)).toBeVisible();
});

/* One lesson */

test("a lesson shows both clocks, the address and plain text from visitors", async () => {
  const { container } = showLesson(trial({ id: "l-1" }));
  expect(
    await screen.findByText("Tuesday 12 January 2027, 17:00–17:50, Taipei time"),
  ).toBeVisible();
  expect(screen.getByText("Tuesday 12 January 2027, 10:00–10:50, Berlin time")).toBeVisible();
  expect(screen.getByText("tom@example.test")).toBeVisible();
  expect(screen.getByText("Order <b>food</b>")).toBeVisible();
  expect(screen.getByRole("button", { name: "Copy payment message" })).toBeVisible();
  await expectAccessible(container);
});

const names = () => screen.queryAllByRole("button").map(({ textContent }) => textContent.trim());
test("only what is possible now is offered", async () => {
  const cases: [AdminLesson, string[]][] = [
    [lesson(), ["Move", "Cancel lesson"]],
    [lesson({ startsAt: NOW - HOUR }), ["Attended", "Missed"]],
    [lesson({ changing: "move" }), []],
    [lesson({ state: "cancelled", zoomUrl: null }), []],
    [owed({ state: "cancelled", outcome: "late", zoomUrl: null }), ["Settle the payment"]],
    [owed({ state: "holding" }), []],
    [
      lesson({ covered: "payment", startsAt: NOW - HOUR }),
      ["Attended", "Missed", "Correct the payment"],
    ],
    [lesson({ covered: "waiver", state: "cancelled", zoomUrl: null }), ["Correct the payment"]],
    [lesson({ covered: "payment", changing: "move" }), []],
  ];
  for (const [as, expected] of cases) {
    const { unmount } = showLesson(as);
    // oxlint-disable-next-line no-await-in-loop -- one page after another
    await screen.findByText("lena@example.test");
    expect(names()).toEqual(expected);
    unmount();
    forgetAnswers();
  }
});

test("Ines moves a lesson and hears what Google made of it", async () => {
  const to = TUESDAY + 5 * MINUTE;
  answersWith("move", lesson({ startsAt: to }));
  const { container } = showLesson();
  await press("Move");
  expect(await screen.findByRole("heading", { name: "Choose a new time" })).toHaveFocus();
  await chooseTime("17:05");
  expect(screen.queryByLabelText(/^Reason/u)).toBeNull();
  await expectAccessible(container);
  await press("Move lesson");
  expect(await screen.findByText(/^Moved to Tuesday 12 January 2027, 17:05/u)).toBeVisible();
  expect(sent(change("move")).body).toEqual({ startsAt: to, acceptedWarnings: [], reason: null });
  expect(sent(TIMES).query.get("moving")).toBe("l-1");
});

test("a move to the present time is refused at once", async () => {
  showLesson();
  await press("Move");
  await enterTime("2027-01-12", "17:00");
  await press("Move lesson");
  expect(await alertText()).toMatch(/at that time already/u);
  expect(sentTo(change("move"))).toEqual([]);
});

test("a late move needs an internal reason and one confirmation", async () => {
  const soon = lesson({ startsAt: NOW + 3 * HOUR });
  const both = ["appointment", "late"];
  routes.set(change("move"), () => warn(...both));
  showLesson(soon);
  await press("Move");
  await chooseTime();
  await press("Move lesson");
  expect(await screen.findByText("Write a short reason.")).toBeVisible();
  expect(sentTo(change("move"))).toEqual([]);
  expect(screen.getByLabelText(/^Reason/u)).toHaveAccessibleDescription(/Only you see this/u);
  type(/^Reason/u, "Ill");
  await press("Move lesson");
  await screen.findByRole("group", { name: "Please check first" });
  answersWith("move", lesson({ startsAt: TUESDAY }));
  await press("Move anyway");
  expect(await screen.findByText(/^Moved to/u)).toBeVisible();
  expect(sent(change("move"), 1).body).toEqual({
    startsAt: TUESDAY,
    acceptedWarnings: both,
    reason: "Ill",
  });
});

test("if only the API knows that it is late, the reason is asked for then", async () => {
  routes.set(change("move"), () => warn("late"));
  showLesson();
  await press("Move");
  await chooseTime("17:05");
  await press("Move lesson");
  await press("Move anyway");
  expect(await screen.findByText("Write a short reason.")).toBeVisible();
  expect(sentTo(change("move"))).toHaveLength(1);
  type(/^Reason/u, "Ill");
  await press("Move anyway");
  await waitFor(() => {
    expect(sent(change("move"), 1).body).toMatchObject({
      reason: "Ill",
      acceptedWarnings: ["late"],
    });
  });
});

test("a move that Google hasn't confirmed or refuses is told apart", async () => {
  answersWith("move", lesson({ changing: "move" }));
  showLesson();
  await press("Move");
  await chooseTime("17:05");
  await press("Move lesson");
  expect(await screen.findByText(/^The new time is being confirmed/u)).toBeVisible();
  routes.set(LESSON, json(lesson()));
  await later(11_000);
  expect(await screen.findByText(/^The lesson couldn’t be moved to .*17:05/u)).toBeVisible();
});

test("cancelling gives the lesson back unless Ines says otherwise, always with a reason", async () => {
  answersWith("cancel", lesson({ state: "cancelled", zoomUrl: null }));
  const { container } = showLesson();
  await press("Cancel lesson");
  expect(await screen.findByRole("heading", { name: "Cancel this lesson?" })).toHaveFocus();
  expect(screen.getByRole("radio", { name: /^Give the lesson back/u })).toBeChecked();
  await expectAccessible(container);
  await press("Cancel the lesson");
  expect(await screen.findByText("Write a short reason.")).toBeVisible();
  expect(sentTo(change("cancel"))).toEqual([]);
  type(/^Reason/u, "Ill");
  await press("Cancel the lesson");
  expect(await screen.findByText(/^Lesson cancelled\. It’s back in the package\./u)).toBeVisible();
  expect(sent(change("cancel")).body).toEqual({ reason: "Ill", useLesson: false });
});

test.each([
  ["package", false, /used up/u, /It’s used up/u],
  ["payment", false, /payment usually stays/iu, /note under Today/u],
  ["waiver", false, /used up/u, /^Lesson cancelled\.$/u],
  [null, true, /still has to be paid/u, /still has to be paid/u],
] as const)(
  "cancelling a lesson covered by %s says what is true",
  async (covered, outstanding, label, told) => {
    const before = lesson({ covered, outstanding });
    answersWith("cancel", { ...before, state: "cancelled", outcome: "late", zoomUrl: null });
    showLesson(before);
    await press("Cancel lesson");
    const use = screen.getAllByRole("radio")[1]?.closest("label");
    expect(use).toHaveTextContent(label);
    if (covered !== "package") expect(screen.queryByText(/into (?:the|their) package/u)).toBeNull();
    fireEvent.click(screen.getAllByRole("radio")[1] ?? document.body);
    flush();
    type(/^Reason/u, "Too late");
    await press("Cancel the lesson");
    expect(await screen.findByText(told)).toBeVisible();
    expect(sent(change("cancel")).body).toEqual({ reason: "Too late", useLesson: true });
  },
);

test("a free call has nothing to give back", async () => {
  answersWith("cancel", lesson({ kind: "call", covered: null, state: "cancelled" }));
  showLesson(lesson({ kind: "call", covered: null, packageId: null }));
  await press("Cancel lesson");
  expect(screen.queryByRole("radio")).toBeNull();
  type(/^Reason/u, "Ill");
  await press("Cancel the lesson");
  expect(await screen.findByText("Lesson cancelled.")).toBeVisible();
});

test("a lost change is repeated with the same key", async () => {
  routes.set(change("cancel"), status(503));
  showLesson();
  await press("Cancel lesson");
  type(/^Reason/u, "Ill");
  await press("Cancel the lesson");
  expect(await alertText()).toMatch(/press the button again/iu);
  answersWith("cancel", lesson({ state: "cancelled" }));
  await press("Cancel the lesson");
  await screen.findByText(/^Lesson cancelled/u);
  expect(sent(change("cancel"), 1)).toEqual(sent(change("cancel")));
});

test("a reload keeps an open form and its focus, and closes it only if it is pointless", async () => {
  showLesson();
  await press("Cancel lesson");
  type(/^Reason/u, "Ill");
  const reason = screen.getByLabelText(/^Reason/u);
  reason.focus();
  await returnToTab();
  expect(sentTo(LESSON)).toHaveLength(2);
  expect(reason).toHaveFocus();
  expect(reason).toHaveValue("Ill");
  routes.set(LESSON, json(lesson({ state: "cancelled" })));
  await returnToTab();
  const told = await screen.findByText(/changed in the meantime/u);
  expect(reason).not.toBeInTheDocument();
  await waitFor(() => {
    expect(told.closest("[tabindex]")).toHaveFocus();
  });
});

test("if a reload takes the focused button away, the page says why", async () => {
  showLesson();
  (await screen.findByRole("button", { name: "Move" })).focus();
  routes.set(LESSON, json(lesson({ state: "cancelled" })));
  await returnToTab();
  const told = await screen.findByText(/changed in the meantime/u);
  await waitFor(() => {
    expect(told.closest("[tabindex]")).toHaveFocus();
  });
});

test("closing a form returns the focus to its button", async () => {
  showLesson();
  await press("Move");
  await press("Keep this time");
  expect(screen.getByRole("button", { name: "Move" })).toHaveFocus();
  await press("Cancel lesson");
  await press("Keep lesson");
  expect(screen.getByRole("button", { name: "Cancel lesson" })).toHaveFocus();
});

/* Settling */

const openSettling = async (as: AdminLesson) => {
  const view = showLesson(as);
  await press("Settle the payment");
  await screen.findByRole("heading", { name: "How is this settled?" });
  return view;
};

test("a payment is summed up and asked about once before it is recorded", async () => {
  answersWith("settle", trial({ id: "l-1", outstanding: false, covered: "payment" }));
  const { container } = await openSettling(trial({ id: "l-1" }));
  expect(screen.queryByRole("radio", { name: /package/u })).toBeNull();
  await pick(/^Payment received/u);
  expect(screen.getByLabelText("Amount received")).toHaveValue("20");
  expect(screen.getByRole("radio", { name: "Wise" })).toBeChecked();
  // Today in Taipei.
  expect(screen.getByLabelText("Received on")).toHaveValue("2027-01-04");
  type("Amount received", "19,50");
  await expectAccessible(container);
  await press("Continue");
  const summary = await screen.findByRole("group", { name: "Is this right?" });
  expect(summary).toHaveTextContent(/US\$19.50 with Wise.*Monday 4 January 2027/u);
  expect(summary).toHaveTextContent(/you can correct it on this page/u);
  expect(summary).toHaveFocus();
  expect(sentTo(change("settle"))).toEqual([]);
  expect(screen.getByLabelText("Amount received")).not.toBeVisible();
  await expectAccessible(container);
  await press("Go back");
  expect(screen.getByLabelText("Amount received")).toHaveValue("19,50");
  await press("Continue");
  await press("Record payment");
  expect(await screen.findByText(/^Recorded\./u)).toBeVisible();
  expect(sent(change("settle")).body).toEqual({
    kind: "payment",
    amountCents: 1950,
    currency: "USD",
    method: "wise",
    receivedOn: "2027-01-04",
  });
});

test("only packages that cover the day and have a lesson left are offered", async () => {
  routes.set(
    PACKAGES,
    json([
      pack({ id: "p-good", reference: "BCA-GOOD" }),
      pack({ id: "p-empty", available: 0 }),
      pack({ id: "p-over", lastDay: "2027-01-11" }),
      pack({ id: "p-later", startsOn: "2027-01-13" }),
    ]),
  );
  answersWith("settle", lesson());
  await openSettling(owed());
  const offered = await screen.findAllByRole("radio", { name: /^Use a lesson from the package/u });
  expect(offered).toHaveLength(1);
  await pick(/^Use a lesson from the package/u);
  await press("Continue");
  await press("Use this package");
  await waitFor(() => {
    expect(sent(change("settle")).body).toEqual({ kind: "package", packageId: "p-good" });
  });
});

test("a waiver needs a reason", async () => {
  answersWith("settle", owed({ outstanding: false, covered: "waiver" }));
  await openSettling(owed());
  await press("Continue");
  expect(await alertText()).toBe("Choose how it is settled.");
  await pick(/^Nothing to pay/u);
  await press("Continue");
  expect(await alertText()).toBe("Write a short reason.");
  type(/^Reason/u, "A gift");
  await press("Continue");
  await press("Waive the payment");
  await waitFor(() => {
    expect(sent(change("settle")).body).toEqual({ kind: "waiver", reason: "A gift" });
  });
});

test("odd amounts, currencies and dates never reach the summary", async () => {
  await openSettling(owed());
  await pick(/^Payment received/u);
  for (const [label, value, message] of [
    ["Amount received", "1,000", /Enter the amount/u],
    ["Currency", "dollars", /three letters/u],
    ["Received on", "", /Enter the day/u],
    ["Received on", "2027-01-05", /can’t be in the future/u],
  ] as const) {
    const before = screen.getByLabelText<HTMLInputElement>(label).value;
    // One field after another.
    /* oxlint-disable no-await-in-loop -- one person clicks one thing after the other */
    type("Amount received", "40");
    await pick("Wise");
    type(label, value);
    await press("Continue");
    expect(await alertText()).toMatch(message);
    type(label, before);
    /* oxlint-enable no-await-in-loop */
  }
  expect(screen.queryByRole("group", { name: "Is this right?" })).toBeNull();
});

test("something settled elsewhere closes the form and says so", async () => {
  routes.set(change("settle"), () => {
    routes.set(LESSON, json(lesson()));
    return new Response(null, { status: 409 });
  });
  await openSettling(owed());
  await pick(/^Nothing to pay/u);
  type(/^Reason/u, "A gift");
  await press("Continue");
  await press("Waive the payment");
  expect(await screen.findByText(/changed in the meantime/u)).toBeVisible();
  expect(screen.queryByRole("group", { name: "Is this right?" })).toBeNull();
});

test("a lesson that was paid shows how much, how and when", async () => {
  const euros = { amountCents: 4050, currency: "EUR", receivedOn: "2027-01-03" };
  for (const [as, text] of [
    [lesson({ covered: "payment" }), "US$45 with Wise, received on Monday 4 January 2027"],
    [
      lesson({ covered: "payment", payment: { ...euros, method: "paypal" } }),
      "40.50 EUR with PayPal, received on Sunday 3 January 2027",
    ],
  ] as const) {
    const { unmount } = showLesson(as);
    // oxlint-disable-next-line no-await-in-loop -- one page after another
    expect(await screen.findByText(text)).toBeVisible();
    unmount();
    forgetAnswers();
  }
});

test("a payment entered by mistake is taken back with a reason", async () => {
  answersWith("settle/undo", owed());
  const { container } = showLesson(lesson({ covered: "payment" }));
  await press("Correct the payment");
  expect(await screen.findByRole("heading", { name: "Undo the recorded payment?" })).toHaveFocus();
  expect(screen.getByText(/^You entered US\$45 with Wise/u)).toBeVisible();
  expect(screen.getByText(/No money is paid back/u)).toBeVisible();
  await expectAccessible(container);
  await press("Undo it");
  expect(await screen.findByText("Write a short reason.")).toBeVisible();
  expect(sentTo(change("settle/undo"))).toEqual([]);
  type(/^Reason/u, "Wrong amount");
  await press("Undo it");
  expect(await screen.findByText("Undone. The payment is open again.")).toBeVisible();
  expect(sent(change("settle/undo")).body).toEqual({ reason: "Wrong amount" });
  expect(screen.getByRole("button", { name: "Settle the payment" })).toBeVisible();
});

test("without the waiver of a cancelled lesson, nothing is owed", async () => {
  const cancelled = lesson({ covered: "waiver", state: "cancelled", zoomUrl: null });
  answersWith("settle/undo", { ...cancelled, covered: null });
  showLesson(cancelled);
  await press("Correct the payment");
  expect(await screen.findByRole("heading", { name: "Undo the waiver?" })).toBeVisible();
  expect(screen.queryByText(/No money is paid back/u)).toBeNull();
  type(/^Reason/u, "Wrong lesson");
  await press("Undo it");
  expect(await screen.findByText(/Nothing has to be paid for this lesson/u)).toBeVisible();
});

test("a payment that was taken back elsewhere closes the form and says so", async () => {
  routes.set(change("settle/undo"), () => {
    routes.set(LESSON, json(owed()));
    return new Response(null, { status: 409 });
  });
  showLesson(lesson({ covered: "payment" }));
  await press("Correct the payment");
  type(/^Reason/u, "Wrong amount");
  await press("Undo it");
  expect(await screen.findByText(/changed in the meantime/u)).toBeVisible();
});

/* Lists */

test("the overview names everyone, divides and reaches further back and ahead", async () => {
  const old = lesson({
    id: "l-old",
    startsAt: NOW - 2 * DAY,
    name: "Ana Silva",
    outcome: "attended",
  });
  routes.set(LESSONS, ({ query }) => {
    const from = Number(query.get("from"));
    const much = lesson({ id: "l-much", startsAt: NOW - 40 * DAY, name: "Bo Chen" });
    return Response.json(shown(...(from <= much.startsAt ? [much] : []), old, lesson()));
  });
  const { container } = inMain(() => <LessonOverview />);
  const upcoming = within(await screen.findByRole("region", { name: "Upcoming lessons" }));
  expect(upcoming.getByRole("link", { name: /Lena Vogt.*17:00–17:50/u })).toHaveAttribute(
    "href",
    "/lessons/l-1",
  );
  const past = within(screen.getByRole("region", { name: "Past and cancelled lessons" }));
  expect(past.getByRole("link", { name: /Ana Silva/u })).toBeVisible();
  await expectAccessible(container);
  const earlier = screen.getByRole("button", { name: "Show earlier lessons" });
  earlier.focus();
  await press("Show earlier lessons");
  expect(await past.findByRole("link", { name: /Bo Chen/u })).toBeVisible();
  expect(past.getByText("Not marked yet")).toBeVisible();
  expect(earlier).toHaveFocus();
});

test("a long list arrives page by page and complete", async () => {
  const many = Array.from({ length: 150 }, (_, index) =>
    lesson({ id: "l-" + index, startsAt: TUESDAY + index * HOUR, name: "Student " + index }),
  );
  routes.set(LESSONS, ({ query }) => {
    const found = many.filter(({ startsAt }) => startsAt >= Number(query.get("from")));
    return Response.json({ items: found.slice(0, 100), more: found.length > 100 });
  });
  inMain(() => <LessonOverview />);
  expect(await screen.findByRole("link", { name: /Student 149 /u })).toBeVisible();
  expect(screen.getAllByRole("link", { name: /^Student/u })).toHaveLength(150);
});

test("a student's page has their lessons and a way to book", async () => {
  const student = {
    id: "s-lena",
    name: "Lena Vogt",
    email: "lena@example.test",
  };
  const path = "GET /api/v1/admin/students/s-lena";
  routes.set(path, json({ ...student, status: "active" }));
  routes.set(LESSONS, json(shown(lesson())));
  const { container, unmount } = inMain(() => <StudentDetail id="s-lena" />);
  expect(await screen.findByRole("link", { name: "Book a lesson" })).toHaveAttribute(
    "href",
    "/lessons/new?student=s-lena",
  );
  expect(
    await screen.findByRole("link", { name: /^Tuesday 12 January 2027, 17:00/u }),
  ).toHaveAttribute("href", "/lessons/l-1");
  expect(sent(LESSONS).query.get("student")).toBe("s-lena");
  await expectAccessible(container);
  unmount();
  routes.set(path, json({ ...student, status: "suspended" }));
  inMain(() => <StudentDetail id="s-lena" />);
  expect(await screen.findByText(/Restore access to book/u)).toBeVisible();
  expect(screen.queryByRole("link", { name: "Book a lesson" })).toBeNull();
});

test("a session that ends during a change leads to sign-in and nothing else", async () => {
  const problems: unknown[] = [];
  const note = (problem: unknown) => {
    problems.push(problem);
  };
  process.on("unhandledRejection", note);
  routes.set(change("cancel"), () => {
    routes.set(LESSON, status(401));
    return new Response(null, { status: 409 });
  });
  showLesson();
  await press("Cancel lesson");
  type(/^Reason/u, "Ill");
  await press("Cancel the lesson");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  await later(50);
  expect(screen.queryByText("lena@example.test")).toBeNull();
  expect(problems).toEqual([]);
  process.off("unhandledRejection", note);
});

/* Answers that arrive late */

const slow = (route: string) => {
  const waiting: ((answer: Response) => void)[] = [];
  routes.set(
    route,
    () =>
      new Promise<Response>((resolve) => {
        waiting.push(resolve);
      }),
  );
  return (answer: Response) => {
    for (const resolve of waiting.splice(0)) resolve(answer);
  };
};
const chooseStudent = (value: string) => {
  fireEvent.change(screen.getByLabelText("Student"), { target: { value } });
  flush();
};

test.each(["time", "student"])(
  "a %s changed during the timezone lookup isn't booked",
  async (what) => {
    const answer = slow(LESSONS);
    routes.set(BOOK, () => warn("appointment"));
    showBooking();
    await chooseTime();
    await press("Book lesson");
    if (what === "time") await pickStart("17:05");
    else chooseStudent("s-ana");
    answer(Response.json(shown(lesson({ timezone: "America/New_York" }))));
    expect(await alertText()).toMatch(/changed your choice/u);
    expect(requests.filter(({ route }) => route.startsWith("POST"))).toEqual([]);
    expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();
  },
);

test("going back to the first student waits for their own timezone", async () => {
  const waiting: ((answer: Response) => void)[] = [];
  routes.set(
    LESSONS,
    () =>
      new Promise<Response>((resolve) => {
        waiting.push(resolve);
      }),
  );
  routes.set(BOOK, json([lesson()]));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  chooseStudent("s-ana");
  chooseStudent("s-lena");
  // The browser ends requests that nobody waits for any more.
  for (const resolve of waiting.slice(0, 2)) resolve(new Response(null, { status: 503 }));
  await later(50);
  expect(sentTo(BOOK)).toEqual([]);
  waiting[2]?.(Response.json(shown(lesson({ timezone: "America/New_York" }))));
  await waitFor(() => {
    expect(sent(BOOK).body).toMatchObject({ timezone: "America/New_York" });
  });
});

test("a time changed while a lost booking is looked up isn't booked", async () => {
  routes.set(BOOK, status(503));
  showBooking();
  await chooseTime();
  await press("Book lesson");
  await screen.findByText(/isn’t booked so far/u);
  await pickStart("17:05");
  const answer = slow(LESSONS);
  await press("Book lesson");
  await pickStart("17:10");
  answer(Response.json(shown()));
  expect(await alertText()).toMatch(/changed your choice/u);
  expect(sentTo(BOOK)).toHaveLength(1);
});

test("a lost move whose time was changed meanwhile isn't said to be repeatable", async () => {
  const answer = slow(change("move"));
  showLesson();
  await press("Move");
  await chooseTime("17:05");
  await press("Move lesson");
  await pickStart("17:10");
  answer(new Response(null, { status: 503 }));
  expect(await alertText()).toMatch(/may have moved to .*17:05/u);
});

test("a move that is refused for what was entered doesn't blame the time", async () => {
  routes.set(change("move"), status(400));
  showLesson(lesson({ startsAt: NOW + 3 * HOUR }));
  await press("Move");
  await chooseTime();
  type(/^Reason/u, "x".repeat(501));
  await press("Move lesson");
  expect(await alertText()).toMatch(/500 characters/u);
  expect(sentTo(change("move"))).toEqual([]);
  type(/^Reason/u, "Ill");
  await press("Move lesson");
  await waitFor(() => {
    expect(screen.getByRole("alert")).toHaveTextContent(/Check what you entered/u);
  });
  expect(screen.getByRole("alert")).not.toHaveTextContent(/15 minutes/u);
});

test("a paid lesson that is used up has no contradictory texts", async () => {
  const paid = lesson({ covered: "payment" });
  answersWith("cancel", { ...paid, state: "cancelled", outcome: "late", zoomUrl: null });
  showLesson(paid);
  await press("Cancel lesson");
  expect(screen.queryByText(/settle the money/u)).toBeNull();
  await pick(/used up/u);
  type(/^Reason/u, "Too late");
  await press("Cancel the lesson");
  const told = await screen.findByText(/^Lesson cancelled/u);
  expect(told).toHaveTextContent(/payment usually stays with you/u);
  expect(told).not.toHaveTextContent(/agree/u);
});

test("a year with five digits is called what it is", async () => {
  showBooking();
  await enterTime("2027-01-12", "17:00");
  const date = screen.getByLabelText("Date");
  // jsdom refuses such a date, browsers don't.
  Object.defineProperty(date, "value", {
    configurable: true,
    writable: true,
    value: "12027-01-12",
  });
  fireEvent.input(date);
  flush();
  await press("Book lesson");
  expect(await alertText()).toMatch(/Check the year/u);
});

const pressed = (value: string) =>
  waitFor(() => {
    expect(screen.getByRole("button", { name: "Attended" })).toHaveAttribute("aria-pressed", value);
  });
test("the same mark again after someone else changed it is a new request", async () => {
  const begun = lesson({ startsAt: NOW - HOUR });
  answersWith("mark", { ...begun, outcome: "attended" });
  showLesson(begun);
  await press("Attended");
  await pressed("true");
  routes.set(LESSON, json({ ...begun, outcome: "missed" }));
  await returnToTab();
  await pressed("false");
  await press("Attended");
  await pressed("true");
  expect(sentTo(change("mark"))).toHaveLength(2);
  expect(sent(change("mark"), 1).key).not.toBe(sent(change("mark")).key);
});
