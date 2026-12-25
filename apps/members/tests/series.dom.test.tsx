import type {
  BookingTerms,
  Lesson,
  LessonPackage,
  PlannedDate,
  Range,
  SeriesDraft,
} from "@bubblychinese/contracts";
import { MAX_SERIES, MAX_TIMES_MS } from "@bubblychinese/contracts/booking";
import { go } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import axe from "axe-core";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BookLesson } from "../src/components/BookLesson";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const at = (iso: string) => Date.parse(iso);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// Monday 09:00 in Berlin.
const NOW = at("2027-01-04T08:00Z");
// 10:00 Berlin.
const TUE_1 = at("2027-01-12T09:00Z");
const TUE_2 = TUE_1 + 7 * DAY;
const TUE_3 = TUE_1 + 14 * DAY;
const TUE_4 = TUE_1 + 21 * DAY;
const TUE_5 = TUE_1 + 28 * DAY;
// 12:00 Berlin.
const TUE_3_ALT = TUE_3 + 2 * HOUR;
// 13:00 Berlin.
const TUE_3_ALT2 = TUE_3 + 3 * HOUR;

const lesson = (change: Partial<Lesson> = {}): Lesson => {
  const { startsAt = TUE_1 } = change;
  return {
    id: "l-" + startsAt,
    kind: "lesson",
    startsAt,
    endsAt: startsAt + 50 * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    outcome: null,
    changing: null,
    seriesId: "ser-1",
    covered: "package",
    outstanding: false,
    freeUntil: startsAt - 24 * HOUR,
    zoomUrl: "https://zoom.example.test/j/1",
    ...change,
  };
};
const pack: LessonPackage = {
  id: "p-1",
  reference: null,
  granted: 10,
  available: 4,
  startsOn: "2027-01-01",
  lastDay: "2027-04-30",
  expired: false,
};
const terms: BookingTerms = {
  needsPackage: true,
  timezone: "Asia/Taipei",
  firstStart: NOW + DAY,
  lastStart: NOW + 112 * DAY,
};

interface Sent {
  route: string;
  query: URLSearchParams;
  key: string | null;
  body: unknown;
}
type Answer = (request: Sent) => Response | Promise<Response>;
const routes = new Map<string, Answer>();
const requests: Sent[] = [];
const json = (body: unknown) => () => Response.json(body);
const status = (code: number) => () => new Response(null, { status: code });
const sentTo = (route: string) => requests.filter((request) => request.route === route);
function sent(route: string, index = 0): Sent {
  const request = sentTo(route).at(index);
  if (!request) throw new Error("Nothing was sent to " + route);
  return request;
}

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
  const starts = body.starts === null ? null : readNumbers(body.starts);
  const parsedEnd: SeriesDraft["weekly"]["end"] =
    typeof end.count === "number"
      ? { count: end.count }
      : { lastDay: typeof end.lastDay === "string" ? end.lastDay : "" };
  const weekdays = readNumbers(body.weekly.weekdays) ?? [];
  return {
    timezone: typeof body.timezone === "string" ? body.timezone : "",
    weekly: {
      weekdays,
      time: typeof body.weekly.time === "string" ? body.weekly.time : "",
      firstDay: typeof body.weekly.firstDay === "string" ? body.weekly.firstDay : "",
      end: parsedEnd,
    },
    starts,
  };
}
function readBookingStarts(body: unknown): number[] {
  if (!isRecord(body)) throw new Error("Expected a booking body");
  return readNumbers(body.starts) ?? [];
}
function rowAt(index: number): HTMLElement {
  const rows = within(screen.getByRole("list", { name: "Planned lessons" })).getAllByRole(
    "listitem",
  );
  const row = rows[index];
  if (!row) throw new Error(`Missing planned row at index ${index}`);
  return row;
}

const LESSONS = "GET /api/v1/member/lessons";
const PACKAGES = "GET /api/v1/member/packages";
const TERMS = "GET /api/v1/member/terms";
const TIMES = "GET /api/v1/member/times";
const PLAN = "POST /api/v1/member/lessons/plan";
const BOOK = "POST /api/v1/member/lessons";

const free: Range[] = [{ from: TUE_1, to: TUE_1 + HOUR }];
const freeIn: Answer = ({ query }) => {
  const [from, to] = [Number(query.get("from")), Number(query.get("to"))];
  if (to - from > MAX_TIMES_MS) return new Response(null, { status: 400 });
  return Response.json(free.filter((range) => range.to >= from && range.from <= to));
};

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

const defaultPlan = (draft: SeriesDraft): PlannedDate[] => {
  const ruleDays = [
    { day: "2027-01-12", start: TUE_1 },
    { day: "2027-01-19", start: TUE_2 },
    { day: "2027-01-26", start: TUE_3 },
    { day: "2027-02-02", start: TUE_4 },
    { day: "2027-02-09", start: TUE_5 },
  ];
  const { end } = draft.weekly;
  const filtered =
    "count" in end
      ? ruleDays.slice(0, end.count)
      : ruleDays.filter(({ day }) => day <= end.lastDay);
  return filtered.map(({ day, start }) => {
    if (draft.starts === null) {
      if (day === "2027-01-26")
        return planned(day, start, "taken", { choices: [TUE_3_ALT, TUE_3_ALT2] });
      return planned(day, start);
    }
    const chosen = draft.starts.find((s) => Math.abs(s - start) < 12 * HOUR);
    if (chosen === undefined) return planned(day, null, "skipped");
    if (chosen === TUE_3)
      return planned(day, chosen, "taken", { choices: [TUE_3_ALT, TUE_3_ALT2] });
    return planned(day, chosen);
  });
};

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Berlin");
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  vi.mocked(go).mockClear();
  requests.length = 0;
  routes.clear();
  routes.set(TIMES, freeIn);
  routes.set(PACKAGES, json([pack]));
  routes.set(TERMS, json(terms));
  routes.set(LESSONS, json([]));
  routes.set(PLAN, ({ body }) => Response.json(defaultPlan(readDraft(body))));
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const url = new URL(path, "https://members.example.test");
    const request = {
      route: (init?.method ?? "GET") + " " + url.pathname,
      query: url.searchParams,
      key: new Headers(init?.headers).get("idempotency-key"),
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    };
    requests.push(request);
    const answer = routes.get(request.route) ?? status(500);
    return Promise.resolve(answer(request));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const press = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("button", { name }));
  flush();
};
const pick = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("radio", { name }));
  flush();
};
const chooseCount = (count: number) => {
  fireEvent.change(screen.getByLabelText("Number of lessons"), {
    target: { value: String(count) },
  });
  flush();
};
// The first lesson, on which nothing is planned before.
const startWeekly = async () => {
  await pick("Every week");
  await pick("10:00");
};
const violations = async (container: Element) => {
  const { violations: found } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return found.map(({ id }) => id);
};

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

async function openWeekly() {
  const view = render(() => (
    <main id="main-content" tabindex={-1}>
      <BookLesson />
    </main>
  ));
  await startWeekly();
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    weekly: { firstDay: "2027-01-12" },
  });
  return view;
}

test("submit is disabled while a clash is open, count follows skips, and booking works", async () => {
  routes.set(BOOK, ({ body }) =>
    Response.json(readBookingStarts(body).map((startsAt) => lesson({ startsAt }))),
  );
  const { container } = await openWeekly();
  const submit = screen.getByRole("button", { name: /^Book 4 lessons$/u });
  expect(submit).toBeDisabled();
  expect(await violations(container)).toEqual([]);

  const rows = within(screen.getByRole("list", { name: "Planned lessons" })).getAllByRole(
    "listitem",
  );
  expect(rows).toHaveLength(4);
  expect(rowAt(2)).toHaveTextContent(/isn’t free/iu);

  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    starts: [TUE_1, TUE_2, TUE_4],
  });

  fireEvent.click(within(rowAt(0)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 2 lessons" })).toBeEnabled();
  });
  fireEvent.click(within(rowAt(1)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 1 lesson" })).toBeEnabled();
  });

  await press("Book 1 lesson");
  expect(await screen.findByText(/Booked 1 lesson/u)).toBeVisible();
  expect(sent(BOOK).body).toMatchObject({
    timezone: "Europe/Berlin",
    starts: [TUE_4],
  });
  const bookedBody = sent(BOOK).body;
  expect(isRecord(bookedBody) && bookedBody.weekly !== null).toBe(true);
  expect(screen.getByRole("link", { name: "See your lessons" })).toHaveAttribute(
    "href",
    "/lessons",
  );
  await expect(violations(container)).resolves.toEqual([]);
});

test("skipping every date keeps submit disabled", async () => {
  routes.set(PLAN, ({ body }) => {
    const draft = readDraft(body);
    return Response.json(
      draft.starts === null || draft.starts.includes(TUE_1)
        ? [planned("2027-01-12", TUE_1)]
        : [planned("2027-01-12", null, "skipped")],
    );
  });
  await openWeekly();
  chooseCount(1);
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 1 lesson" })).toBeEnabled();
  });
  await press(/^Skip/u);
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book lessons" })).toBeDisabled();
  });
});

test("Other time re-plans with chosen starts and can move a later date to no-lesson", async () => {
  let step = 0;
  routes.set(PLAN, ({ body }) => {
    step += 1;
    const draft = readDraft(body);
    if (draft.starts?.includes(TUE_3_ALT)) {
      return Response.json([
        planned("2027-01-12", TUE_1),
        planned("2027-01-19", TUE_2),
        planned("2027-01-26", TUE_3_ALT),
        planned("2027-02-02", TUE_4, "no-lesson"),
      ]);
    }
    return Response.json(defaultPlan(draft));
  });
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Choose another time/u }));
  flush();
  await pick(/12:00/u);
  await waitFor(() => {
    expect(step).toBeGreaterThanOrEqual(2);
    expect(rowAt(3)).toHaveTextContent(/No lesson left/iu);
  });
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    starts: [TUE_1, TUE_2, TUE_3_ALT, TUE_4],
  });
  expect(screen.getByRole("button", { name: /Book 4 lessons/u })).toBeDisabled();
});

test("one lesson more extends by one rule date up to 24 while keeping choices", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });

  await press("One lesson more");
  await waitFor(() => {
    expect(
      within(screen.getByRole("list", { name: "Planned lessons" })).getAllByRole("listitem"),
    ).toHaveLength(5);
  });
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    weekly: { end: { count: 5 } },
    starts: [TUE_1, TUE_2, TUE_4, TUE_5],
  });
  expect(screen.getByRole("button", { name: "Book 4 lessons" })).toBeEnabled();

  routes.set(PLAN, ({ body }) => {
    const draft = readDraft(body);
    const count = "count" in draft.weekly.end ? draft.weekly.end.count : MAX_SERIES;
    return Response.json(
      Array.from({ length: count }, (_, index) => {
        const start = TUE_1 + index * 7 * DAY;
        return planned(new Date(start + HOUR).toISOString().slice(0, 10), start);
      }),
    );
  });
  chooseCount(MAX_SERIES);
  await waitFor(() => {
    expect(
      within(screen.getByRole("list", { name: "Planned lessons" })).getAllByRole("listitem"),
    ).toHaveLength(MAX_SERIES);
  });
  expect(screen.getByRole("button", { name: "One lesson more" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("a 409 marks the newly taken date and keeps all other choices intact", async () => {
  let conflicted = false;
  routes.set(PLAN, ({ body }) => {
    const draft = readDraft(body);
    const starts = draft.starts ?? [TUE_1, TUE_2, TUE_3, TUE_4];
    const items: [string, number][] = [
      ["2027-01-12", TUE_1],
      ["2027-01-19", TUE_2],
      ["2027-01-26", TUE_3],
      ["2027-02-02", TUE_4],
    ];
    return Response.json(
      items.map(([day, fallback]) => {
        const chosen = starts.find((s) => Math.abs(s - fallback) < 12 * HOUR);
        if (chosen === undefined) return planned(day, null, "skipped");
        if (conflicted && day === "2027-01-19")
          return planned(day, chosen, "taken", { choices: [TUE_2 + 2 * HOUR] });
        if (chosen === TUE_3) return planned(day, chosen, "taken", { choices: [TUE_3_ALT] });
        return planned(day, chosen);
      }),
    );
  });
  routes.set(BOOK, () => {
    conflicted = true;
    return new Response(null, { status: 409 });
  });

  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Choose another time/u }));
  flush();
  await pick(/12:00/u);
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 4 lessons" })).toBeEnabled();
  });
  fireEvent.click(within(rowAt(3)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });

  await press("Book 3 lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no longer available/iu);
  expect(rowAt(1)).toHaveTextContent(/isn’t free/iu);
  expect(rowAt(2)).toHaveTextContent(/12:00/u);
  expect(rowAt(3)).toHaveTextContent(/Skipped/iu);
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    starts: [TUE_1, TUE_2, TUE_3_ALT],
  });
  expect(screen.getByRole("button", { name: /Book 3 lessons/u })).toBeDisabled();
});

test("clock-change date disables submit until chosen or skipped", async () => {
  // 01:30 CET.
  const FIRST = at("2027-03-28T00:30Z");
  // 03:30 CEST.
  const SECOND = at("2027-03-28T01:30Z");
  routes.set(PLAN, ({ body }) => {
    const draft = readDraft(body);
    if (draft.starts === null)
      return Response.json([
        planned("2027-03-28", null, "clock-change", { choices: [FIRST, SECOND] }),
      ]);
    const pickStart = draft.starts[0];
    return Response.json(
      pickStart === undefined
        ? [planned("2027-03-28", null, "skipped")]
        : [planned("2027-03-28", pickStart)],
    );
  });
  await openWeekly();
  expect(screen.getByText(/The clocks change/iu)).toBeVisible();
  expect(screen.getByRole("button", { name: "Book 1 lesson" })).toBeDisabled();
  await pick(/03:30/u);
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 1 lesson" })).toBeEnabled();
  });
});

test("nothing is planned before the first lesson is chosen", async () => {
  const { container } = render(() => <BookLesson />);
  await pick("Every week");
  await screen.findByRole("radio", { name: "10:00" });
  expect(screen.getByText(/First lesson: Tuesday 12 January 2027/u)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Every week" })).toBeVisible();
  expect(screen.queryByLabelText("Number of lessons")).toBeNull();
  expect(screen.getByRole("button", { name: "Book lessons" })).toBeDisabled();
  expect(sentTo(PLAN)).toHaveLength(0);
  expect(await violations(container)).toEqual([]);
});

test("a time chosen for one lesson stays for every week, and is planned once", async () => {
  render(() => <BookLesson />);
  await pick("10:30");
  await pick("Every week");
  expect(await screen.findByRole("heading", { name: "Every Tuesday at 10:30" })).toBeVisible();
  await screen.findByRole("list", { name: "Planned lessons" });
  expect(sentTo(PLAN)).toHaveLength(1);
  expect(sent(PLAN).body).toMatchObject({
    weekly: { weekdays: [2], time: "10:30", firstDay: "2027-01-12", end: { count: 4 } },
    starts: null,
  });
});

test("further weekdays join the first one, which can't be removed", async () => {
  await openWeekly();
  expect(screen.getByRole("checkbox", { name: "Tuesday" })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Thursday" }));
  flush();
  expect(
    await screen.findByRole("heading", { name: "Every Tuesday and Thursday at 10:00" }),
  ).toBeVisible();
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    weekly: { weekdays: [2, 4] },
  });
});

test("the calendar shows the other dates", async () => {
  await openWeekly();
  // They aren't free for a first lesson, so they are no choices but still marked.
  await waitFor(() => {
    const marked = [...document.querySelectorAll(".bc-picker__planned")];
    expect(marked.map((day) => day.textContent)).toEqual(["19", "26"]);
  });
});

test("the timezone changes the weekday and time of the rule", async () => {
  await openWeekly();
  await press("Change timezone");
  fireEvent.change(screen.getByLabelText("Timezone"), { target: { value: "Pacific/Honolulu" } });
  flush();
  expect(await screen.findByRole("heading", { name: "Every Monday at 23:00" })).toBeVisible();
  await waitFor(() => {
    expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
      timezone: "Pacific/Honolulu",
      weekly: { weekdays: [1], time: "23:00", firstDay: "2027-01-11" },
    });
  });
});

test("the number begins with the lessons that are left", async () => {
  routes.set(PACKAGES, json([{ ...pack, available: 2 }]));
  await openWeekly();
  expect(screen.getByLabelText("Number of lessons")).toHaveValue("2");
});

test("one lesson fewer keeps what was skipped", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(1)).getByRole("button", { name: /^Skip/u }));
  flush();
  await press("One lesson fewer");
  await waitFor(() => {
    expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
      weekly: { end: { count: 3 } },
      starts: [TUE_1, TUE_3],
    });
  });
});

test("503 on plan shows calm retry message without blaming Google", async () => {
  routes.set(PLAN, status(503));
  render(() => (
    <main id="main-content" tabindex={-1}>
      <BookLesson />
    </main>
  ));
  await startWeekly();
  const text = await screen.findByText(/can’t show free times right now/iu);
  expect(text).not.toHaveTextContent(/google|calendar|server|error/iu);
  routes.set(PLAN, ({ body }) => Response.json(defaultPlan(readDraft(body))));
  await press("Try again");
  await screen.findByRole("list", { name: "Planned lessons" });
});

test("temporary failure retries with the same idempotency key", async () => {
  routes.set(BOOK, status(503));
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  await press("Book 3 lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/press the button again/iu);
  routes.set(BOOK, ({ body }) =>
    Response.json(
      readBookingStarts(body).map((startsAt) => lesson({ startsAt, state: "holding" })),
    ),
  );
  await press("Book 3 lessons");
  expect(await screen.findByText(/Being confirmed: 3 lessons/iu)).toBeVisible();
  expect(sentTo(BOOK)).toHaveLength(2);
  expect(sent(BOOK, 0).key).toBe(sent(BOOK, 1).key);
});

test("Include brings back a skipped date", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  await press(/^Include/u);
  await waitFor(() => {
    expect(within(rowAt(2)).getByRole("button", { name: /^Skip/u })).not.toHaveAttribute(
      "aria-disabled",
    );
  });
  expect(screen.getByRole("button", { name: "Book 4 lessons" })).toBeDisabled();
  expect(sent(PLAN, sentTo(PLAN).length - 1).body).toMatchObject({
    starts: [TUE_1, TUE_2, TUE_3, TUE_4],
  });
});

test("editing the rule during TemporaryFailure lookup aborts stale submission", async () => {
  routes.set(BOOK, status(503));
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  await press("Book 3 lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/press the button again/iu);

  const pendingLessons = held();
  routes.set(LESSONS, () => pendingLessons.promise);
  routes.set(BOOK, status(500));
  await pick("11:00");
  await screen.findByRole("list", { name: "Planned lessons" });
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });

  // Trigger a lookup for the lost booking, then edit the rule while it is in flight.
  await press("Book 3 lessons");
  await pick("10:30");
  pendingLessons.resolve(Response.json([]));
  expect(await screen.findByRole("alert")).toHaveTextContent(/changed your choice/iu);
  expect(sentTo(BOOK)).toHaveLength(1);
});

test("focus stays off document.body when pressing Skip and during reload", async () => {
  await openWeekly();
  const pendingPlan = held();
  routes.set(PLAN, () => pendingPlan.promise);
  const skip = within(rowAt(2)).getByRole("button", { name: /^Skip/u });
  skip.focus();
  fireEvent.click(skip);
  flush();
  expect(document.activeElement).not.toBe(document.body);
  expect(document.activeElement).toBe(rowAt(2));
  pendingPlan.resolve(
    Response.json([
      planned("2027-01-12", TUE_1),
      planned("2027-01-19", TUE_2),
      planned("2027-01-26", null, "skipped"),
      planned("2027-02-02", TUE_4),
    ]),
  );
  await waitFor(() => {
    expect(within(rowAt(2)).getByRole("button", { name: /^Include/u })).not.toHaveAttribute(
      "aria-disabled",
    );
  });
  expect(document.activeElement).not.toBe(document.body);
  expect(document.activeElement).toBe(rowAt(2));
});

test.each([
  { code: 400, expected: /Check the weekly rule/iu },
  { code: 403, expected: /can’t book weekly lessons right now/iu },
  { code: 404, expected: /couldn’t find your booking details/iu },
  { code: 409, expected: /couldn’t check those dates right now/iu },
])("member plan failure $code shows mode-appropriate copy", async ({ code, expected }) => {
  routes.set(PLAN, status(code));
  render(() => (
    <main id="main-content" tabindex={-1}>
      <BookLesson />
    </main>
  ));
  await startWeekly();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(expected);
  expect(alert).not.toHaveTextContent(/google|calendar|today|student/iu);
});

test("member submit failures show mode-appropriate single notices", async () => {
  routes.set(PLAN, ({ body }) => Response.json(defaultPlan(readDraft(body))));
  const { unmount } = await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  routes.set(BOOK, status(409));
  routes.set(PLAN, status(409));
  await press("Book 3 lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  const conflict = screen.getByRole("alert");
  expect(conflict).toHaveTextContent(/couldn’t check those dates right now/iu);
  expect(conflict).not.toHaveTextContent(/google|calendar|today|review the marked dates/iu);
  unmount();

  routes.set(PLAN, ({ body }) => Response.json(defaultPlan(readDraft(body))));
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  routes.set(BOOK, status(404));
  const planCalls = sentTo(PLAN).length;
  await press("Book 3 lessons");
  expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/iu);
  expect(sentTo(PLAN)).toHaveLength(planCalls);
});

test("Validation submit preserves validation message when re-plan fails with 503", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  routes.set(BOOK, status(400));
  routes.set(PLAN, status(503));
  await press("Book 3 lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  expect(screen.getByRole("alert")).toHaveTextContent(/Check what you entered and try again/iu);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByText(/can’t show free times right now/iu)).toBeNull();
});

test("Validation submit shows validation message when re-plan succeeds with no blocked dates", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  routes.set(BOOK, status(400));
  await press("Book 3 lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  expect(screen.getByRole("alert")).toHaveTextContent(/Check what you entered and try again/iu);
});

test("Validation submit with 400 re-plan shows one rule-correction notice without Try again", async () => {
  await openWeekly();
  fireEvent.click(within(rowAt(2)).getByRole("button", { name: /^Skip/u }));
  flush();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Book 3 lessons" })).toBeEnabled();
  });
  routes.set(BOOK, status(400));
  routes.set(PLAN, status(400));
  await press("Book 3 lessons");
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  expect(screen.getByRole("alert")).toHaveTextContent(/Check the weekly rule/iu);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});
