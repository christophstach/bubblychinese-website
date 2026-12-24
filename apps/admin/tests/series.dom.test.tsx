import type { AdminLesson, PlannedDate, RestPlan, SeriesDraft } from "@bubblychinese/contracts";
import { go } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BookForStudent } from "../src/components/BookForStudent";
import { LessonDetail } from "../src/components/LessonDetail";
import {
  at,
  BOOK,
  closeOffice,
  DAY,
  expectAccessible,
  HOUR,
  json,
  LESSON,
  lesson,
  LESSONS,
  openOffice,
  pick,
  press,
  routes,
  sent,
  sentTo,
  shown,
  status,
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

const PLAN = "POST /api/v1/admin/students/s-lena/lessons/plan";
const REST_PLAN = "POST /api/v1/admin/lessons/l-1/rest/plan";
const REST = "POST /api/v1/admin/lessons/l-1/rest";

// 2027-01-12T09:00Z = 10:00 Berlin = 17:00 Taipei.
const TUE_1 = TUESDAY;
const TUE_2 = TUE_1 + 7 * DAY;
const TUE_3 = TUE_1 + 14 * DAY;
const TUE_4 = TUE_1 + 21 * DAY;
// 12:00 Berlin.
const TUE_2_MOVED = TUE_2 + 2 * HOUR;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const readNumbers = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every((entry): entry is number => typeof entry === "number")
    ? value
    : null;
function readDraft(body: unknown): SeriesDraft {
  if (!isRecord(body) || !isRecord(body.weekly) || !isRecord(body.weekly.end)) {
    throw new Error("Expected a SeriesDraft body");
  }
  const { end } = body.weekly;
  return {
    timezone: typeof body.timezone === "string" ? body.timezone : "",
    weekly: {
      weekdays: readNumbers(body.weekly.weekdays) ?? [],
      time: typeof body.weekly.time === "string" ? body.weekly.time : "",
      firstDay: typeof body.weekly.firstDay === "string" ? body.weekly.firstDay : "",
      end:
        typeof end.count === "number"
          ? { count: end.count }
          : { lastDay: typeof end.lastDay === "string" ? end.lastDay : "" },
    },
    starts: body.starts === null ? null : readNumbers(body.starts),
  };
}
function rowAt(index: number): HTMLElement {
  const row = within(screen.getByRole("list", { name: "Planned lessons" })).getAllByRole(
    "listitem",
  )[index];
  if (!row) throw new Error(`Missing planned row at index ${index}`);
  return row;
}

function held() {
  const settlers: ((response: Response) => void)[] = [];
  const promise = new Promise<Response>((settle) => {
    settlers.push(settle);
  });
  return {
    promise,
    resolve: (response: Response) => {
      for (const settle of settlers) settle(response);
    },
  };
}

const planned = (
  day: string,
  startsAt: number | null,
  statusValue: PlannedDate["status"] = "free",
  extra: Partial<PlannedDate> = {},
): PlannedDate => ({
  day,
  startsAt,
  status: statusValue,
  choices: [],
  outstanding: false,
  warnings: [],
  ...extra,
});

const inMain = (page: () => ReturnType<typeof LessonDetail>) =>
  render(() => (
    <main id="main-content" tabindex={-1}>
      {page()}
    </main>
  ));
const showBooking = (student: string | null = "s-lena") =>
  inMain(() => <BookForStudent student={student} />);
const showLesson = (as: AdminLesson = lesson({ seriesId: "ser-1" })) => {
  routes.set(LESSON, json(as));
  return inMain(() => <LessonDetail id="l-1" />);
};

/* Booking a series for a student */

test("Every week requires a student first before calling plan", async () => {
  routes.set(PLAN, json([planned("2027-01-12", TUE_1)]));
  showBooking(null);
  await pick("Every week");
  expect(await screen.findByText(/Choose a student first/iu)).toBeVisible();
  expect(sentTo(PLAN)).toEqual([]);
  fireEvent.change(screen.getByLabelText("Student"), { target: { value: "s-lena" } });
  flush();
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(sentTo(PLAN)).toHaveLength(1);
});

test("Ines confirms warnings for a series, and changing choices clears pending warnings", async () => {
  routes.set(
    LESSONS,
    json(shown(lesson({ timezone: "Europe/Berlin", startsAt: at("2027-01-01T09:00Z") }))),
  );
  routes.set(PLAN, () =>
    Response.json([
      planned("2027-01-12", TUE_1),
      planned("2027-01-19", TUE_2, "taken", { warnings: ["appointment"] }),
      planned("2027-01-26", TUE_3, "no-lesson", { outstanding: true, warnings: ["no-lesson"] }),
    ]),
  );
  routes.set(BOOK, () => warn("appointment", "no-lesson"));
  const { container } = showBooking("s-lena");
  await waitFor(() => {
    expect(screen.getByLabelText("The student’s timezone")).toHaveValue("Europe/Berlin");
  });
  await pick("Every week");
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(screen.getByRole("list", { name: "Planned lessons" })).toHaveTextContent(/Taipei time/iu);
  expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  await expectAccessible(container);

  await press("Book 3 lessons");
  const box = await screen.findByRole("group", { name: "Please check first" });
  expect(within(box).getAllByRole("listitem")).toHaveLength(2);
  expect(sent(BOOK, 0).body).toMatchObject({
    timezone: "Europe/Berlin",
    starts: [TUE_1, TUE_2, TUE_3],
    acceptedWarnings: [],
  });

  fireEvent.change(screen.getByLabelText("The student’s timezone"), {
    target: { value: "America/New_York" },
  });
  flush();
  expect(screen.queryByRole("button", { name: "Book anyway" })).toBeNull();

  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  await press("Book 3 lessons");
  await screen.findByRole("group", { name: "Please check first" });
  routes.set(
    BOOK,
    json([
      lesson({ startsAt: TUE_1 }),
      lesson({ startsAt: TUE_2 }),
      lesson({ startsAt: TUE_3, outstanding: true }),
    ]),
  );
  await press("Book anyway");
  expect(await screen.findByText(/Booked 3 lessons/iu)).toBeVisible();
  expect(sent(BOOK, 2).body).toMatchObject({
    acceptedWarnings: ["appointment", "no-lesson"],
  });
  expect(sent(BOOK, 1).key).not.toBe(sent(BOOK, 2).key);
});

test("lesson clash disables series submit even for Ines", async () => {
  routes.set(PLAN, () =>
    Response.json([planned("2027-01-12", TUE_1), planned("2027-01-19", TUE_2, "lesson")]),
  );
  showBooking("s-lena");
  await pick("Every week");
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(screen.getByRole("button", { name: "Book 1 lesson" })).toBeDisabled();
});

test("409 without warnings on admin series booking re-plans and preserves other choices", async () => {
  let clash = false;
  routes.set(PLAN, ({ body }) => {
    const draft = readDraft(body);
    const starts = draft.starts ?? [TUE_1, TUE_2];
    return Response.json([
      starts.includes(TUE_1)
        ? planned("2027-01-12", TUE_1)
        : planned("2027-01-12", null, "skipped"),
      clash
        ? planned("2027-01-19", TUE_2, "lesson")
        : starts.includes(TUE_2)
          ? planned("2027-01-19", TUE_2)
          : planned("2027-01-19", null, "skipped"),
    ]);
  });
  routes.set(BOOK, () => {
    clash = true;
    return new Response(null, { status: 409 });
  });
  showBooking("s-lena");
  await pick("Every week");
  await screen.findByRole("list", { name: "Planned lessons" });
  await press("Book 2 lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Review the marked dates/iu);
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({ starts: [TUE_1, TUE_2] });
  expect(await screen.findByRole("button", { name: "Book 1 lesson" })).toBeDisabled();
});

/* Changing remaining lessons of a series */

test("non-series lessons do not offer Change remaining lessons", async () => {
  showLesson(lesson({ seriesId: null }));
  await screen.findByRole("button", { name: "Move" });
  expect(screen.queryByRole("button", { name: "Change remaining lessons" })).toBeNull();
});

test("Change remaining lessons lists moved lessons, requires reason, sends preview lessons, and handles warnings", async () => {
  const restPlan = (): RestPlan => ({
    lessons: [
      { id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_1 },
      { id: "l-2", startsAt: TUE_2_MOVED, originalAt: TUE_2, moved: true, becomes: TUE_2 },
      { id: "l-3", startsAt: TUE_3, originalAt: null, moved: true, becomes: null },
    ],
    dates: [
      planned("2027-01-12", TUE_1),
      planned("2027-01-19", TUE_2, "free", { warnings: ["late"] }),
      planned("2027-01-26", TUE_4),
    ],
  });
  routes.set(REST_PLAN, () => Response.json(restPlan()));
  routes.set(REST, () => warn("late"));

  const { container } = showLesson(lesson({ seriesId: "ser-1" }));
  await press("Change remaining lessons");
  await screen.findByRole("list", { name: "Planned lessons" });

  const movedBox = screen.getByRole("region", { name: "Moved individually before" });
  expect(within(movedBox).getAllByRole("listitem")).toHaveLength(2);
  expect(movedBox).toHaveTextContent(/had its own time from the start/iu);

  const changesBox = screen.getByRole("region", { name: "What will change" });
  expect(changesBox).toHaveTextContent(/1 kept/iu);
  expect(changesBox).toHaveTextContent(/1 moved/iu);
  expect(changesBox).toHaveTextContent(/1 added/iu);
  expect(changesBox).toHaveTextContent(/1 cancelled/iu);
  await expectAccessible(container);

  await press("Change remaining lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Write a short reason/iu);
  expect(sentTo(REST)).toEqual([]);

  type("Reason, for your records", "Moved to Wednesdays");
  await press("Change remaining lessons");
  const confirm = await screen.findByRole("group", { name: "Please check first" });
  expect(confirm).toHaveTextContent(/too late for the student to move/iu);
  expect(sent(REST, 0).body).toMatchObject({
    lessons: [
      { id: "l-1", startsAt: TUE_1, becomes: TUE_1 },
      { id: "l-2", startsAt: TUE_2_MOVED, becomes: TUE_2 },
      { id: "l-3", startsAt: TUE_3, becomes: null },
    ],
  });

  routes.set(REST, json([lesson({ seriesId: "ser-1", startsAt: TUE_1, changing: "move" })]));
  await press("Change anyway");
  expect(await screen.findByText(/being confirmed/iu)).toBeVisible();
  expect(sent(REST, 1).body).toMatchObject({
    acceptedWarnings: ["late"],
    reason: "Moved to Wednesdays",
  });
});

test("rest 409 without warnings re-plans, and 409 from rest/plan explains what blocks it", async () => {
  const initialPlan: RestPlan = {
    lessons: [{ id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_2 }],
    dates: [planned("2027-01-19", TUE_2)],
  };
  routes.set(REST_PLAN, json(initialPlan));
  routes.set(REST, () => {
    routes.set(REST_PLAN, status(409));
    return new Response(null, { status: 409 });
  });
  showLesson(lesson({ seriesId: "ser-1" }));
  await press("Change remaining lessons");
  await screen.findByRole("list", { name: "Planned lessons" });
  type("Reason, for your records", "Student asked");
  await press("Change remaining lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  expect(screen.getByRole("alert")).toHaveTextContent(/open in Google Calendar|started/iu);
});

test("rest clears warnings immediately on 409 without warnings and handles 404/403 without re-plan", async () => {
  const initialPlan: RestPlan = {
    lessons: [{ id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_2 }],
    dates: [planned("2027-01-19", TUE_2, "free", { warnings: ["late"] })],
  };
  routes.set(REST_PLAN, json(initialPlan));
  routes.set(REST, () => warn("late"));
  showLesson(lesson({ seriesId: "ser-1" }));
  await press("Change remaining lessons");
  await screen.findByRole("list", { name: "Planned lessons" });
  type("Reason, for your records", "Student asked");
  await press("Change remaining lessons");
  await screen.findByRole("group", { name: "Please check first" });

  const pendingReplan = held();
  routes.set(REST_PLAN, () => pendingReplan.promise);
  routes.set(REST, status(409));
  await press("Change anyway");
  await waitFor(() => {
    expect(screen.queryByRole("group", { name: "Please check first" })).toBeNull();
  });
  pendingReplan.resolve(Response.json(initialPlan));
  expect(await screen.findByRole("alert")).toHaveTextContent(/changed in the meantime/iu);

  const callsBeforeNotFound = sentTo(REST_PLAN).length;
  routes.set(REST, status(404));
  await press("Change remaining lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/iu);
  expect(sentTo(REST_PLAN)).toHaveLength(callsBeforeNotFound);

  routes.set(REST, status(403));
  await press("Change remaining lessons");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  expect(sentTo(REST_PLAN)).toHaveLength(callsBeforeNotFound);
});

test("BookForStudent shows one student-mode notice when plan returns 409 and preserves skips", async () => {
  let failPlan = false;
  routes.set(PLAN, ({ body }) => {
    if (failPlan) return new Response(null, { status: 409 });
    const draft = readDraft(body);
    const starts = draft.starts ?? [TUE_1, TUE_2, TUE_3];
    return Response.json(
      [
        ["2027-01-12", TUE_1],
        ["2027-01-19", TUE_2],
        ["2027-01-26", TUE_3],
      ].map(([day, time]) => {
        const entryDay = typeof day === "string" ? day : "";
        const entryTime = typeof time === "number" ? time : 0;
        return starts.includes(entryTime)
          ? planned(entryDay, entryTime)
          : planned(entryDay, null, "skipped");
      }),
    );
  });
  routes.set(BOOK, () => {
    failPlan = true;
    return new Response(null, { status: 409 });
  });
  showBooking("s-lena");
  await pick("Every week");
  await screen.findByRole("list", { name: "Planned lessons" });
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: "Skip" }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 2 lessons" })).toBeEnabled();
  });
  await press("Book 2 lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(/couldn’t check dates for this student/iu);
  expect(alert).not.toHaveTextContent(/today|google calendar|review the marked dates/iu);
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({ starts: [TUE_1, TUE_2] });
});

test("rest preview keeps button disabled when nothing would change", async () => {
  routes.set(
    REST_PLAN,
    json({
      lessons: [{ id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_1 }],
      dates: [planned("2027-01-12", TUE_1)],
    } satisfies RestPlan),
  );
  showLesson(lesson({ seriesId: "ser-1" }));
  await press("Change remaining lessons");
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(screen.getByText(/same times as the current series/iu)).toBeVisible();
  expect(screen.getByRole("button", { name: "Change remaining lessons" })).toBeDisabled();
});

test("rest submit sends the latest preview lessons after skipping a date", async () => {
  routes.set(REST_PLAN, ({ body }) => {
    const draft = readDraft(body);
    if (draft.starts?.length === 1) {
      return Response.json({
        lessons: [
          { id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_1 },
          { id: "l-2", startsAt: TUE_2, originalAt: TUE_2, moved: false, becomes: null },
        ],
        dates: [planned("2027-01-12", TUE_1), planned("2027-01-19", null, "skipped")],
      } satisfies RestPlan);
    }
    return Response.json({
      lessons: [
        { id: "l-1", startsAt: TUE_1, originalAt: TUE_1, moved: false, becomes: TUE_1 },
        { id: "l-2", startsAt: TUE_2, originalAt: TUE_2, moved: false, becomes: TUE_2 },
      ],
      dates: [planned("2027-01-12", TUE_1), planned("2027-01-19", TUE_2)],
    } satisfies RestPlan);
  });
  routes.set(REST, json([lesson({ id: "l-1", seriesId: "ser-1", startsAt: TUE_1 })]));
  showLesson(lesson({ seriesId: "ser-1" }));
  await press("Change remaining lessons");
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(screen.getByRole("button", { name: "Change remaining lessons" })).toBeDisabled();

  fireEvent.click(within(rowAt(1)).getByRole("button", { name: "Skip" }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Change remaining lessons" })).toBeEnabled();
  });
  type("Reason, for your records", "Drop second lesson");
  await press("Change remaining lessons");
  await waitFor(() => {
    expect(sentTo(REST)).toHaveLength(1);
  });
  expect(sent(REST, 0).body).toMatchObject({
    lessons: [
      { id: "l-1", startsAt: TUE_1, becomes: TUE_1 },
      { id: "l-2", startsAt: TUE_2, becomes: null },
    ],
    starts: [TUE_1],
  });
});
