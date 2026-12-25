import type { BookingTerms, Lesson, LessonPackage, Range } from "@bubblychinese/contracts";
import { MAX_TIMES_MS } from "@bubblychinese/contracts/booking";
import { go } from "@bubblychinese/portal-ui/navigation";
import { createTask, createTimeChoice, TimePicker } from "@bubblychinese/ui";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import axe from "axe-core";
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BookLesson } from "../src/components/BookLesson";
import { MyLessons } from "../src/components/MyLessons";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const at = (iso: string) => Date.parse(iso);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Monday morning in Berlin.
const NOW = at("2027-01-04T08:00Z");
const TUESDAY = at("2027-01-12T09:00Z");
const lesson = (change: Partial<Lesson> = {}): Lesson => {
  const { startsAt = TUESDAY } = change;
  return {
    id: "l-1",
    kind: "lesson",
    startsAt,
    endsAt: startsAt + 50 * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    outcome: null,
    changing: null,
    seriesId: null,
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
  lastDay: "2027-02-14",
  expired: false,
};

const terms: BookingTerms = {
  needsPackage: true,
  timezone: "Asia/Taipei",
  firstStart: NOW + 24 * HOUR,
  lastStart: NOW + 112 * 24 * HOUR,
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

const LESSONS = "GET /api/v1/member/lessons";
const PACKAGES = "GET /api/v1/member/packages";
const TERMS = "GET /api/v1/member/terms";
const TIMES = "GET /api/v1/member/times";
const BOOK = "POST /api/v1/member/lessons";
const MOVE = "POST /api/v1/member/lessons/l-1/move";
const CANCEL = "POST /api/v1/member/lessons/l-1/cancel";

let free: Range[];
// Like the API: only what lies in the range that was asked for.
const freeIn: Answer = ({ query }) => {
  const [from, to] = [Number(query.get("from")), Number(query.get("to"))];
  if (to - from > MAX_TIMES_MS) return new Response(null, { status: 400 });
  return Response.json(
    free
      .map((range) => ({ from: Math.max(range.from, from), to: Math.min(range.to, to) }))
      .filter((range) => range.from <= range.to),
  );
};

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Berlin");
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  vi.mocked(go).mockClear();
  requests.length = 0;
  routes.clear();
  free = [
    { from: TUESDAY, to: TUESDAY + HOUR },
    { from: at("2027-01-14T09:00Z"), to: at("2027-01-14T09:55Z") },
  ];
  routes.set(TIMES, freeIn);
  routes.set(PACKAGES, json([pack]));
  routes.set(TERMS, json(terms));
  routes.set(LESSONS, json([]));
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
// Common times are listed. The timeline has all others.
const pickStart = async (start: string) => {
  const listed = await screen.findAllByRole("radio", { name: /^\d\d:\d\d/u });
  const isListed = listed.some((radio) => radio.getAttribute("aria-label")?.startsWith(start));
  if (isListed) {
    await pick(start);
    return;
  }
  if (!screen.queryByRole("slider")) await press("Show more times");
  const slider = screen.getByRole("slider");
  fireEvent.keyDown(slider, { key: "PageDown" });
  for (let steps = 0; steps < 300; steps += 1) {
    if (slider.getAttribute("aria-valuetext") === start) return;
    fireEvent.keyDown(slider, { key: steps < 50 ? "PageDown" : "ArrowRight" });
    flush();
  }
  throw new Error("No start at " + start);
};
const chooseTime = async (start = "10:00", day = "Tuesday 12 January 2027") => {
  await pick(day);
  await pickStart(start);
};
const chooseTimezone = (id: string) => {
  const change = screen.queryByRole("button", { name: "Change timezone" });
  if (change) fireEvent.click(change);
  flush();
  fireEvent.change(screen.getByLabelText("Timezone"), { target: { value: id } });
  flush();
};
const violations = async (container: Element) => {
  const { violations: found } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return found.map(({ id }) => id);
};
const later = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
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

// The picker alone, as other sites use it.
function showPicker(options: Partial<Parameters<typeof createTimeChoice>[0]> = {}) {
  const load = vi.fn((range: Range, _signal: AbortSignal) =>
    Promise.resolve({
      ok: true as const,
      value: free.filter(({ from }) => from >= range.from && from <= range.to),
    }),
  );
  const holder: { choice?: ReturnType<typeof createTimeChoice> } = {};
  const view = render(() => {
    const choice = createTimeChoice({ load, minutes: 50, ...options });
    holder.choice = choice;
    return <TimePicker id="test" choice={choice} />;
  });
  if (!holder.choice) throw new Error("No picker");
  return { ...view, choice: holder.choice, load };
}

const startsShown = () =>
  within(screen.getByRole("group", { name: /2027$/u }))
    .getAllByRole("radio")
    .map((radio) => radio.getAttribute("aria-label"));

test("the first free day is open, and every choice is a native radio group", async () => {
  const { container, choice } = showPicker();
  expect(await screen.findByRole("radio", { name: "Tuesday 12 January 2027" })).toBeChecked();
  expect(startsShown()).toEqual(["10:00", "10:30", "11:00"]);
  expect(choice.start()).toBeUndefined();
  await pick("10:30");
  expect(choice.start()).toBe(TUESDAY + 30 * MINUTE);
  // Radios with one name share a tab stop, and the arrow keys move between them.
  const names = screen.getAllByRole("radio").map((radio) => radio.getAttribute("name"));
  expect(new Set(names)).toEqual(new Set(["test-day", "test-start"]));
  expect(container.querySelectorAll("[tabindex]")).toHaveLength(0);
  expect(await violations(container)).toEqual([]);
});

test("the timeline reaches every start by keyboard and leaves the list alone", async () => {
  free = [
    { from: TUESDAY, to: TUESDAY + 5 * MINUTE },
    { from: TUESDAY + 3 * HOUR, to: TUESDAY + 3 * HOUR + 5 * MINUTE },
  ];
  const { container, choice } = showPicker();
  await press("Show more times");
  const slider = screen.getByRole("slider", { name: "Start time" });
  expect(slider).toHaveAttribute("aria-valuetext", "No time chosen");
  const seen = Array.from({ length: 5 }, () => {
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    flush();
    return slider.getAttribute("aria-valuetext");
  });
  expect(seen).toEqual(["10:00", "10:05", "13:00", "13:05", "13:05"]);
  expect(startsShown()).toEqual(["10:00", "13:00"]);
  expect(await violations(container)).toEqual([]);
  await press("Hide the timeline");
  expect(startsShown()).toEqual(["10:00", "13:00", "13:05"]);
  expect(screen.getByRole("radio", { name: "13:05" })).toBeChecked();
  expect(choice.start()).toBe(TUESDAY + 3 * HOUR + 5 * MINUTE);
});

test("pressing where nothing is free takes the nearest free start", async () => {
  free = [
    { from: TUESDAY, to: TUESDAY + 5 * MINUTE },
    { from: TUESDAY + 3 * HOUR, to: TUESDAY + 3 * HOUR + 5 * MINUTE },
  ];
  const { choice } = showPicker();
  await press("Show more times");
  const slider = screen.getByRole("slider");
  fireEvent.input(slider, { target: { value: String(TUESDAY + HOUR) } });
  flush();
  expect(choice.start()).toBe(TUESDAY + 5 * MINUTE);
  fireEvent.change(slider);
  expect(slider).toHaveValue(String(TUESDAY + 5 * MINUTE));
});

test("the five-minute buttons stay within a free stretch", async () => {
  free = [
    { from: TUESDAY, to: TUESDAY + 5 * MINUTE },
    { from: TUESDAY + 3 * HOUR, to: TUESDAY + 3 * HOUR },
  ];
  const { choice } = showPicker();
  await pick("10:00");
  await press("Show more times");
  expect(screen.getByRole("button", { name: /earlier/u })).toHaveAttribute("aria-disabled", "true");
  await press(/later/u);
  expect(choice.start()).toBe(TUESDAY + 5 * MINUTE);
  await press(/later/u);
  expect(choice.start()).toBe(TUESDAY + 5 * MINUTE);
  await press(/earlier/u);
  expect(choice.start()).toBe(TUESDAY);
});

test("the present time of a lesson that moves doesn't cut a free stretch in two", async () => {
  showPicker({ hidden: TUESDAY + 10 * MINUTE });
  await screen.findByRole("radio", { name: "10:00" });
  expect(startsShown()).toEqual(["10:00", "10:30", "11:00"]);
});

test("the picker opens the first month with free times", async () => {
  free = [{ from: at("2027-03-02T09:00Z"), to: at("2027-03-02T09:00Z") }];
  const { choice } = showPicker();
  expect(await screen.findByRole("radio", { name: "Tuesday 2 March 2027" })).toBeChecked();
  expect(choice.month()).toBe("2027-03");
});

test("the picker looks for free times only up to the last bookable moment", async () => {
  free = [{ from: at("2027-03-02T09:00Z"), to: at("2027-03-02T09:00Z") }];
  const { load } = showPicker({ last: () => at("2027-02-20T00:00Z") });
  expect(await screen.findByText("No free times in January 2027.")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
});

test("a lesson that moves opens at its own day, not at an earlier one", async () => {
  showPicker({ near: at("2027-01-13T09:00Z") });
  expect(await screen.findByRole("radio", { name: "Thursday 14 January 2027" })).toBeChecked();
});

test("another day starts over with its own times", async () => {
  const { choice } = showPicker();
  await chooseTime();
  await pick("Thursday 14 January 2027");
  expect(choice.start()).toBeUndefined();
  expect(startsShown()).toEqual(["10:00", "10:30"]);
  expect(screen.getByRole("radio", { name: "10:00" })).not.toBeChecked();
});

test("changing the timezone keeps the chosen instant, even on another day", async () => {
  const { choice } = showPicker();
  await chooseTime();
  chooseTimezone("Pacific/Auckland");
  expect(choice.start()).toBe(TUESDAY);
  expect(await screen.findByRole("radio", { name: "22:00" })).toBeChecked();
  chooseTimezone("Pacific/Honolulu");
  await waitFor(() => {
    expect(screen.getByRole("radio", { name: "Monday 11 January 2027" })).toBeChecked();
  });
  expect(screen.getByRole("radio", { name: "23:00" })).toBeChecked();
  expect(choice.start()).toBe(TUESDAY);
});

test("the detected timezone is offered even if the browser's list lacks it", () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["Europe/Berlin"]);
  showPicker();
  fireEvent.click(screen.getByRole("button", { name: "Change timezone" }));
  flush();
  const select = screen.getByLabelText("Timezone");
  expect(select).toHaveFocus();
  expect(select).toHaveValue(new Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(within(select).getByRole("option", { name: "Berlin" })).toBeInTheDocument();
  vi.mocked(Intl.supportedValuesOf).mockRestore();
});

test("an older answer never replaces a newer one", async () => {
  const answers = new Map<number, (value: Range[]) => void>();
  const signals: AbortSignal[] = [];
  const load = (range: Range, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<{ ok: true; value: Range[] }>((resolve) => {
      answers.set(range.from, (value) => {
        resolve({ ok: true, value });
      });
    });
  };
  showPicker({ load });
  await waitFor(() => {
    expect(answers.size).toBe(1);
  });
  await press("Next month");
  await press("Next month");
  await waitFor(() => {
    expect(answers.size).toBe(3);
  });
  const [january, february, march] = [...answers.values()];
  march?.([{ from: at("2027-03-02T09:00Z"), to: at("2027-03-02T09:00Z") }]);
  expect(await screen.findByRole("radio", { name: "Tuesday 2 March 2027" })).toBeVisible();
  january?.([{ from: TUESDAY, to: TUESDAY }]);
  february?.([]);
  await later(50);
  expect(screen.getAllByRole("radio", { name: /2027$/u })).toHaveLength(1);
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, true, false]);
});

test("the 25-hour day at the end of October is complete", async () => {
  vi.setSystemTime(at("2027-10-04T08:00Z"));
  free = [{ from: at("2027-10-31T22:55Z"), to: at("2027-10-31T22:55Z") }];
  routes.set(TERMS, json({ ...terms, lastStart: at("2027-12-01T00:00Z") }));
  routes.set(TIMES, freeIn);
  render(() => <BookLesson />);
  await chooseTime("23:55", "Sunday 31 October 2027");
  expect(sentTo(TIMES)).toHaveLength(2);
});

test("a month without free times leads to the next one", async () => {
  free = [{ from: at("2027-02-02T09:00Z"), to: at("2027-02-02T09:00Z") }];
  showPicker();
  await screen.findByRole("radio", { name: "Tuesday 2 February 2027" });
  await press("Previous month");
  expect(await screen.findByText("No free times in January 2027.")).toBeVisible();
  const previous = screen.getByRole("button", { name: "Previous month" });
  expect(previous).toHaveAttribute("aria-disabled", "true");
  await press("Show February 2027");
  expect(await screen.findByRole("radio", { name: "Tuesday 2 February 2027" })).toBeVisible();
  // The pressed button is gone, so the focus moves on instead of getting lost.
  expect(screen.getByRole("button", { name: "Next month" })).toHaveFocus();
});

test("a student books a lesson with one request, however often they press", async () => {
  const answer = held();
  routes.set(BOOK, () => answer.promise);
  const { container } = render(() => <BookLesson />);
  expect(await screen.findByText("4 lessons")).toBeVisible();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a day and a time first.");
  await chooseTime();
  expect(screen.getByText("Tuesday 12 January 2027, 10:00–10:50")).toBeVisible();
  expect(await violations(container)).toEqual([]);
  await press("Book lesson");
  fireEvent.click(await screen.findByRole("button", { name: "Booking…" }));
  answer.resolve(Response.json([lesson()]));
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent(/Booked: Tuesday 12 January 2027, 10:00–10:50, Berlin time/u);
  expect(done).toHaveTextContent(/free until Monday 11 January 2027, 10:00/u);
  await waitFor(() => {
    expect(done.parentElement).toHaveFocus();
  });
  expect(sentTo(BOOK)).toHaveLength(1);
  expect(sent(BOOK).body).toEqual({ timezone: "Europe/Berlin", weekly: null, starts: [TUESDAY] });
  expect(sent(BOOK).key?.length).toBeGreaterThan(8);
  expect(await violations(container)).toEqual([]);
});

test("a retry after a lost connection repeats the key, and a changed request doesn't", async () => {
  routes.set(BOOK, () => Promise.reject(new TypeError("network")));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/can’t be booked twice/u);
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(BOOK)).toHaveLength(2);
  });
  await screen.findByRole("button", { name: "Book lesson" });
  await pickStart("10:05");
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(BOOK)).toHaveLength(3);
  });
  const [first, second, third] = sentTo(BOOK).map(({ key }) => key);
  expect(second).toBe(first);
  expect(third).not.toBe(first);
});

test("a booking whose answer got lost is found", async () => {
  routes.set(BOOK, () => {
    routes.set(LESSONS, json([lesson()]));
    return new Response(null, { status: 503 });
  });
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByText(/^Booked: Tuesday 12 January 2027, 10:00/u)).toBeVisible();
});

test("if a lost booking can't be looked up, the page says so and never books a second lesson", async () => {
  routes.set(BOOK, () => {
    routes.set(LESSONS, status(503));
    return new Response(null, { status: 503 });
  });
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/can’t tell whether/u);
  await screen.findByRole("button", { name: "Book lesson" });
  // The warning outlives a new choice, and another booking has to wait for the answer.
  chooseTimezone("Europe/London");
  await pick("Thursday 14 January 2027");
  await pick("09:00");
  expect(screen.getByRole("alert")).toHaveTextContent(/can’t tell whether/u);
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(LESSONS)).toHaveLength(3);
  });
  await screen.findByRole("button", { name: "Book lesson" });
  expect(sentTo(BOOK)).toHaveLength(1);
  routes.set(LESSONS, json([lesson()]));
  await press("Check again");
  expect(await screen.findByText(/^Booked: Tuesday 12 January 2027, 09:00/u)).toBeVisible();
  expect(sentTo(BOOK)).toHaveLength(1);
});

test("a lost booking that shows up later is found before another one is sent", async () => {
  routes.set(BOOK, status(503));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/can’t be booked twice/u);
  await pick("10:30");
  routes.set(LESSONS, json([lesson()]));
  await press("Book lesson");
  expect(await screen.findByText(/^Booked: Tuesday 12 January 2027, 10:00/u)).toBeVisible();
  expect(sentTo(BOOK)).toHaveLength(1);
});

test("a booking that Google hasn't confirmed updates by itself", async () => {
  routes.set(BOOK, json([lesson({ state: "holding", zoomUrl: null })]));
  routes.set(LESSONS, json([lesson({ state: "holding", zoomUrl: null })]));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByText(/^Being confirmed/u)).toBeVisible();
  expect(screen.queryByText(/^Booked/u)).toBeNull();
  routes.set(LESSONS, json([lesson()]));
  await later(10_000);
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  const asked = sentTo(LESSONS).length;
  await later(30_000);
  expect(sentTo(LESSONS)).toHaveLength(asked);
});

test("a booking that Google refuses is not shown as booked, and a new try gets a new key", async () => {
  routes.set(BOOK, json([lesson({ state: "failed", zoomUrl: null })]));
  routes.set(LESSONS, json([lesson({ state: "failed", zoomUrl: null })]));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t be confirmed/u);
  await press("Choose another time");
  await screen.findByRole("radio", { name: "Tuesday 12 January 2027" });
  await chooseTime();
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(BOOK)).toHaveLength(2);
  });
  expect(sent(BOOK, 1).key).not.toBe(sent(BOOK).key);
});

test.each([409, 400])(
  "a time that is gone keeps the day and loads fresh times: %s",
  async (code) => {
    routes.set(BOOK, () => {
      free = [{ from: TUESDAY + 30 * MINUTE, to: TUESDAY + HOUR }];
      return new Response(null, { status: code });
    });
    render(() => <BookLesson />);
    await chooseTime();
    await press("Book lesson");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Tuesday 12 January 2027, 10:00 is no longer available/u,
    );
    expect(screen.getByRole("radio", { name: "Tuesday 12 January 2027" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "10:00" })).toBeNull();
    expect(screen.getByRole("radio", { name: "10:30" })).not.toBeChecked();
    expect(await screen.findByRole("button", { name: "Book lesson" })).toBeVisible();
  },
);

test("a refusal without a visible cause doesn't name one", async () => {
  routes.set(BOOK, status(409));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/couldn’t book that time/u);
  expect(alert).not.toHaveTextContent(/taken|no longer|package/u);
});

test("without lessons, a student who needs a package gets the way to one and no picker", async () => {
  routes.set(PACKAGES, json([{ ...pack, available: 0 }]));
  render(() => <BookLesson />);
  const text = await screen.findByText(/You have no lessons left/u);
  expect(text).not.toHaveTextContent(/pay later/u);
  expect(screen.getByRole("link", { name: /See lesson packages/u })).toHaveAttribute(
    "href",
    "https://bubblychinese.academy/pricing",
  );
  expect(screen.queryByRole("button", { name: "Change timezone" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Book lesson" })).toBeNull();
  await later(50);
  expect(sentTo(TIMES)).toEqual([]);
});

test("without lessons, a student who may pay later books, and is told about the payment", async () => {
  routes.set(PACKAGES, json([{ ...pack, available: 0 }]));
  routes.set(TERMS, json({ ...terms, needsPackage: false }));
  routes.set(BOOK, json([lesson({ covered: null, outstanding: true })]));
  render(() => <BookLesson />);
  expect(await screen.findByText(/You have no lessons left/u)).toHaveTextContent(/pay later/u);
  await chooseTime();
  expect(screen.queryByText(/no lesson left for that day/u)).toBeNull();
  await press("Book lesson");
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  expect(screen.getByText(/arrange the payment with you/u)).toBeVisible();
});

test("the last lesson can be booked, and only then the page asks for a package", async () => {
  routes.set(PACKAGES, json([{ ...pack, available: 1 }]));
  routes.set(BOOK, () => {
    routes.set(PACKAGES, json([{ ...pack, available: 0 }]));
    return Response.json([lesson()]);
  });
  routes.set(LESSONS, json([lesson()]));
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  await waitFor(() => {
    expect(sentTo(PACKAGES)).toHaveLength(2);
  });
  await later(20);
  expect(screen.getByText(/^Booked/u)).toBeVisible();
  await press("Book another lesson");
  const text = await screen.findByText(/You have no lessons left/u);
  await waitFor(() => {
    expect(document.activeElement?.contains(text)).toBe(true);
  });
  expect(document.body).not.toHaveFocus();
});

test("package days are days in the teaching timezone", async () => {
  // 17:00 in Berlin on the last day is already the next one in Taipei.
  routes.set(PACKAGES, json([{ ...pack, lastDay: "2027-01-12" }]));
  free = [{ from: at("2027-01-12T15:55Z"), to: at("2027-01-12T16:00Z") }];
  render(() => <BookLesson />);
  await chooseTime("16:55");
  expect(screen.queryByText(/no lesson left for that day/u)).toBeNull();
  await pickStart("17:00");
  expect(await screen.findByText(/no lesson left for that day/u)).toBeVisible();
  expect(sentTo(BOOK)).toEqual([]);
});

test("the picker ends at the last bookable month", async () => {
  routes.set(TERMS, json({ ...terms, lastStart: at("2027-02-20T00:00Z") }));
  render(() => <BookLesson />);
  await press("Next month");
  expect(await screen.findByText("February 2027")).toBeVisible();
  expect(screen.getByRole("button", { name: "Next month" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await press("Next month");
  expect(screen.getByText("February 2027")).toBeVisible();
});

test("without a limit the picker goes on", async () => {
  const { choice } = showPicker({ near: at("2030-01-10T00:00Z") });
  await press("Next month");
  expect(choice.month()).toBe("2030-02");
});

test("the picker offers the timezone it was given", () => {
  vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["Europe/Berlin"]);
  showPicker({ timezone: "Asia/Kathmandu" });
  expect(screen.getByText(/^Times in Kathmandu/u)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Change timezone" }));
  flush();
  expect(screen.getByLabelText("Timezone")).toHaveValue("Asia/Kathmandu");
  vi.mocked(Intl.supportedValuesOf).mockRestore();
});

test.each([TERMS, TIMES])(
  "while booking isn't possible, the page stays calm: %s",
  async (route) => {
    const works = routes.get(route) ?? status(500);
    routes.set(route, status(503));
    render(() => (
      <main id="main-content" tabindex={-1}>
        <BookLesson />
      </main>
    ));
    const text = await screen.findByText(/can’t show free times right now/u);
    expect(text).not.toHaveTextContent(/calendar|Google|server|error/iu);
    routes.set(route, works);
    await press("Try again");
    expect(document.body).not.toHaveFocus();
    expect(await screen.findByRole("radio", { name: "Tuesday 12 January 2027" })).toBeVisible();
  },
);

test("an old message goes when the choice changes, and doesn't hide a newer one", async () => {
  routes.set(BOOK, status(409));
  render(() => <BookLesson />);
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Choose a day/u);
  await chooseTime();
  expect(screen.queryByRole("alert")).toBeNull();
  await press("Book lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t book that time/u);
  await screen.findByRole("button", { name: "Book lesson" });
  free = [{ from: TUESDAY + 30 * MINUTE, to: TUESDAY + HOUR }];
  chooseTimezone("Europe/Paris");
  await waitFor(() => {
    expect(screen.getByRole("alert")).toHaveTextContent(/no longer available/u);
  });
});

test("a session that ended leads to the sign-in page", async () => {
  routes.set(TIMES, status(401));
  render(() => <BookLesson />);
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
});

test("lessons show what is coming, then what was", async () => {
  routes.set(
    LESSONS,
    json([
      lesson({ id: "next" }),
      lesson({ id: "wait", startsAt: TUESDAY + 24 * HOUR, state: "holding", zoomUrl: null }),
      lesson({
        id: "moving",
        startsAt: TUESDAY + 48 * HOUR,
        changing: "move",
        covered: null,
        outstanding: true,
      }),
      lesson({ id: "leaving", startsAt: TUESDAY + 72 * HOUR, changing: "cancel" }),
      lesson({ id: "off", startsAt: TUESDAY + 96 * HOUR, state: "cancelled", zoomUrl: null }),
      ...(["attended", "missed", null] as const).map((outcome, index) =>
        lesson({
          id: "past-" + index,
          startsAt: NOW - (index + 1) * 48 * HOUR,
          outcome,
          zoomUrl: null,
        }),
      ),
      lesson({ id: "late", startsAt: NOW - 200 * HOUR, state: "cancelled", outcome: "late" }),
      lesson({ id: "never", startsAt: NOW - 300 * HOUR, state: "failed", zoomUrl: null }),
    ]),
  );
  const { container } = render(() => <MyLessons />);
  const upcoming = await screen.findByRole("list", { name: "Upcoming lessons" });
  const items = within(upcoming).getAllByRole("listitem");
  expect(items).toHaveLength(4);
  expect(screen.getByText(/Berlin time/u)).toBeVisible();
  const [next, wait, moving, leaving] = items;
  expect(next).toHaveTextContent(/Tuesday 12 January 2027, 10:00–10:50/u);
  expect(next).toHaveTextContent(/Booked/u);
  expect(screen.getByRole("link", { name: /Zoom.*Tuesday 12/u })).toHaveAttribute(
    "href",
    "https://zoom.example.test/j/1",
  );
  expect(wait).toHaveTextContent(/Being confirmed/u);
  expect(moving).toHaveTextContent(/New time being confirmed/u);
  expect(moving).toHaveTextContent(/Payment open/u);
  expect(leaving).toHaveTextContent(/Cancellation being confirmed/u);
  for (const item of [wait, moving, leaving])
    if (item) expect(within(item).queryAllByRole("button")).toEqual([]);
  const past = within(screen.getByRole("list", { name: "Past and cancelled lessons" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".bc-badge")?.textContent);
  expect(past).toEqual([
    "Cancelled",
    "Attended",
    "Missed",
    "Past",
    "Cancelled and used up",
    "Couldn’t be confirmed",
  ]);
  expect(await violations(container)).toEqual([]);
});

test("an unsafe Zoom address never becomes a link", async () => {
  routes.set(LESSONS, json([lesson({ zoomUrl: "javascript:alert(1)" })]));
  render(() => <MyLessons />);
  await screen.findByRole("heading", { name: /Tuesday 12 January/u });
  expect(screen.queryByRole("link", { name: /Zoom/u })).toBeNull();
});

test("moving hides the current time, confirms the new one and keeps the focus", async () => {
  routes.set(LESSONS, json([lesson()]));
  const { container } = render(() => <MyLessons />);
  await press(/^Move/u);
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: "Choose a new time" })).toHaveFocus();
  });
  await pick("Tuesday 12 January 2027");
  expect(screen.queryByRole("radio", { name: "10:00" })).toBeNull();
  expect(sent(TIMES).query.get("moving")).toBe("l-1");
  expect(sent(TIMES).query.get("kind")).toBe("lesson");
  await pick("10:30");
  expect(await violations(container)).toEqual([]);
  const moved = lesson({ startsAt: TUESDAY + 30 * MINUTE });
  routes.set(MOVE, json(moved));
  routes.set(LESSONS, json([moved]));
  await press("Move lesson");
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent(/Moved to Tuesday 12 January 2027, 10:30–11:20/u);
  await waitFor(() => {
    expect(done.parentElement).toHaveFocus();
  });
  expect(sent(MOVE).body).toEqual({ startsAt: TUESDAY + 30 * MINUTE });
});

test("closing a form gives the focus back to its button", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  await press(/^Move/u);
  await press("Keep this time");
  await waitFor(() => {
    expect(screen.getByRole("button", { name: /^Move/u })).toHaveFocus();
  });
  await press(/^Cancel/u);
  await press("Keep lesson");
  await waitFor(() => {
    expect(screen.getByRole("button", { name: /^Cancel/u })).toHaveFocus();
  });
});

test("a move that isn't confirmed yet, and one that Google refuses", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  await press(/^Move/u);
  await chooseTime("10:30");
  routes.set(MOVE, json(lesson({ changing: "move" })));
  routes.set(LESSONS, json([lesson({ changing: "move" })]));
  await press("Move lesson");
  expect(await screen.findByText(/^Your new time is being confirmed/u)).toBeVisible();
  expect(screen.getByRole("listitem")).toHaveTextContent(/New time being confirmed/u);
  routes.set(LESSONS, json([lesson()]));
  await later(10_000);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/couldn’t move/u);
  expect(alert).toHaveTextContent(/stays on Tuesday 12 January 2027, 10:00/u);
  // What happened stays true, even if the lesson changes later in another way.
  routes.set(LESSONS, json([lesson({ startsAt: TUESDAY + 30 * MINUTE })]));
  fireEvent.focus(window);
  await screen.findByRole("heading", { name: /10:30–11:20/u });
  expect(screen.getByRole("alert")).toHaveTextContent(/couldn’t move/u);
});

test("a move to a time that is gone keeps the form and the day", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  await press(/^Move/u);
  await chooseTime("10:30");
  routes.set(MOVE, () => {
    free = [{ from: TUESDAY + 45 * MINUTE, to: TUESDAY + HOUR }];
    return new Response(null, { status: 409 });
  });
  await press("Move lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no longer available/u);
  expect(screen.getByRole("radio", { name: "Tuesday 12 January 2027" })).toBeChecked();
});

test("a lesson that turned late can't be moved, and the page says who can", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  const move = await screen.findByRole("button", { name: /^Move/u });
  vi.setSystemTime(TUESDAY - 24 * HOUR + 1);
  fireEvent.click(move);
  const text = await screen.findByText(/Ines can still move it/u);
  await waitFor(() => {
    expect(text).toHaveFocus();
  });
  expect(screen.queryByRole("button", { name: /^Move/u })).toBeNull();
  expect(screen.getByRole("button", { name: /^Cancel/u })).toBeVisible();
});

test("at the last free moment the lesson comes back", async () => {
  vi.setSystemTime(TUESDAY - 24 * HOUR);
  vi.spyOn(Date, "now").mockReturnValue(TUESDAY - 24 * HOUR);
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  await press(/^Cancel/u);
  expect(await screen.findByText(/goes back into your package/u)).toBeVisible();
  const gone = lesson({ state: "cancelled", zoomUrl: null });
  routes.set(CANCEL, json(gone));
  routes.set(LESSONS, json([gone]));
  await press("Cancel lesson");
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent(/Lesson cancelled.*back in your package/u);
  await waitFor(() => {
    expect(done.parentElement).toHaveFocus();
  });
  expect(sent(CANCEL).body).toEqual({ acceptLate: false });
  vi.mocked(Date.now).mockRestore();
});

test.each([
  [
    "payment",
    "You paid for this lesson separately. Ines sees that you cancelled and arranges the rest with you.",
  ],
  ["waiver", null],
  [null, null],
] as const)(
  "a lesson covered by %s doesn't claim to go back into a package",
  async (covered, text) => {
    const single = lesson({ covered, outstanding: covered === null });
    routes.set(LESSONS, json([single]));
    render(() => <MyLessons />);
    await press(/^Cancel/u);
    const offer = await screen.findByText(/^Cancelling is free until/u);
    expect(offer).not.toHaveTextContent(/package/u);
    if (text === null) expect(offer).not.toHaveTextContent(/paid/u);
    else expect(offer).toHaveTextContent(text);
    const gone = { ...single, state: "cancelled" as const, outstanding: false, zoomUrl: null };
    routes.set(CANCEL, json(gone));
    routes.set(LESSONS, json([gone]));
    await press("Cancel lesson");
    const done = await screen.findByRole("status");
    expect(done).toHaveTextContent(/^Lesson cancelled/u);
    expect(done).not.toHaveTextContent(/package/u);
  },
);

test("a late cancellation asks first and then uses the lesson", async () => {
  vi.setSystemTime(TUESDAY - 24 * HOUR + 1);
  routes.set(LESSONS, json([lesson()]));
  const { container } = render(() => <MyLessons />);
  await press(/^Cancel/u);
  expect(await screen.findByText(/the lesson is used up/u)).toBeVisible();
  expect(sentTo(CANCEL)).toEqual([]);
  expect(await violations(container)).toEqual([]);
  const left = lesson({ changing: "cancel", outcome: "late" });
  routes.set(CANCEL, json(left));
  routes.set(LESSONS, json([left]));
  await press("Cancel and use up the lesson");
  expect(await screen.findByText(/^Your lesson is cancelled and used up/u)).toBeVisible();
  expect(sent(CANCEL).body).toEqual({ acceptLate: true });
});

test("a deadline that passes while the form is open leads to the question, not to a late cancellation", async () => {
  routes.set(LESSONS, json([lesson()]));
  routes.set(CANCEL, status(409));
  render(() => <MyLessons />);
  await press(/^Cancel/u);
  await screen.findByText(/goes back into your package/u);
  vi.setSystemTime(TUESDAY - 24 * HOUR + 1);
  await press("Cancel lesson");
  const question = await screen.findByRole("heading", { name: "Cancel and use up this lesson?" });
  await waitFor(() => {
    expect(question).toHaveFocus();
  });
  expect(sentTo(CANCEL).map(({ body }) => body)).toEqual([{ acceptLate: false }]);
  routes.set(CANCEL, json(lesson({ state: "cancelled", outcome: "late", zoomUrl: null })));
  await press("Cancel and use up the lesson");
  await screen.findByText(/^Your lesson is cancelled and used up/u);
  expect(sent(CANCEL, 1).body).toEqual({ acceptLate: true });
  expect(sent(CANCEL, 1).key).not.toBe(sent(CANCEL).key);
});

test("a deadline this device doesn't see yet still leads to the question", async () => {
  routes.set(LESSONS, json([lesson()]));
  routes.set(CANCEL, status(409));
  render(() => <MyLessons />);
  await press(/^Cancel/u);
  await press("Cancel lesson");
  const text = await screen.findByText(/couldn’t cancel this lesson for free/u);
  expect(text).toHaveTextContent(/used up/u);
  expect(text).not.toHaveTextContent(/was free until/u);
  expect(sentTo(CANCEL)).toHaveLength(1);
});

test("a cancellation refused because the lesson changed shows how it stands", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  await press(/^Cancel/u);
  routes.set(CANCEL, status(409));
  routes.set(LESSONS, json([lesson({ changing: "move" })]));
  await press("Cancel lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/changed in the meantime/u);
  expect(screen.queryByText(/use up/u)).toBeNull();
});

test("while something is open the list reloads quietly, and stops when the page is left", async () => {
  const waiting = lesson({ id: "wait", startsAt: TUESDAY + 24 * HOUR, state: "holding" });
  routes.set(LESSONS, json([lesson(), waiting]));
  const { unmount } = render(() => <MyLessons />);
  await press(/^Move/u);
  await pick("Tuesday 12 January 2027");
  const day = screen.getByRole("radio", { name: "Tuesday 12 January 2027" });
  day.focus();
  await later(10_000);
  expect(sentTo(LESSONS)).toHaveLength(2);
  // A failed reload keeps what is there and goes on.
  routes.set(LESSONS, status(503));
  await later(10_000);
  expect(sentTo(LESSONS)).toHaveLength(3);
  expect(day).toBeInTheDocument();
  expect(day).toBeChecked();
  expect(day).toHaveFocus();
  await later(10_000);
  expect(sentTo(LESSONS)).toHaveLength(4);
  unmount();
  await later(30_000);
  expect(sentTo(LESSONS)).toHaveLength(4);
});

test("a student without lessons sees no empty lists", async () => {
  render(() => <MyLessons />);
  expect(await screen.findByText("No upcoming lessons.")).toBeVisible();
  expect(screen.queryByRole("list")).toBeNull();
});

test("the list keeps a lesson's row while it reloads", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  const button = await screen.findByRole("button", { name: /^Move/u });
  fireEvent.focus(window);
  await waitFor(() => {
    expect(sentTo(LESSONS)).toHaveLength(2);
  });
  await later(20);
  expect(button).toBeInTheDocument();
});

test("a move that is sent just after the deadline closes the form and says who can still move", async () => {
  routes.set(LESSONS, json([lesson()]));
  routes.set(MOVE, status(409));
  render(() => <MyLessons />);
  await press(/^Move/u);
  await chooseTime("10:30");
  vi.setSystemTime(TUESDAY - 24 * HOUR + 1);
  await press("Move lesson");
  const text = await screen.findByText(/Ines can still move it/u);
  await waitFor(() => {
    expect(text).toHaveFocus();
  });
  expect(screen.queryByRole("heading", { name: "Choose a new time" })).toBeNull();
  expect(sentTo(MOVE)).toHaveLength(1);
});

test("if this device's clock is behind, a refused move also names the deadline", async () => {
  routes.set(LESSONS, json([lesson()]));
  routes.set(MOVE, status(409));
  render(() => <MyLessons />);
  await press(/^Move/u);
  await chooseTime("10:30");
  await press("Move lesson");
  expect(await screen.findByRole("alert")).toHaveTextContent(/may be too close to move/u);
});

test.each([/^Move/u, /^Cancel/u])(
  "a lesson that is cancelled elsewhere closes its open form with a word: %s",
  async (name) => {
    routes.set(LESSONS, json([lesson()]));
    render(() => <MyLessons />);
    await press(name);
    await waitFor(() => {
      expect(document.activeElement?.tagName).toBe("H4");
    });
    routes.set(LESSONS, json([lesson({ state: "cancelled", zoomUrl: null })]));
    fireEvent.focus(window);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/changed in the meantime/u);
    await waitFor(() => {
      expect(alert.parentElement).toHaveFocus();
    });
    expect(document.querySelector("h4")).toBeNull();
  },
);

test("a focused button that a reload takes away hands the focus on", async () => {
  routes.set(LESSONS, json([lesson()]));
  render(() => <MyLessons />);
  (await screen.findByRole("button", { name: /^Move/u })).focus();
  vi.setSystemTime(TUESDAY - 24 * HOUR + 1);
  fireEvent.focus(window);
  const text = await screen.findByText(/Ines can still move it/u);
  await waitFor(() => {
    expect(text).toHaveFocus();
  });
  screen.getByRole("button", { name: /^Cancel/u }).focus();
  routes.set(LESSONS, json([lesson({ state: "cancelled", zoomUrl: null })]));
  fireEvent.focus(window);
  const alert = await screen.findByRole("alert");
  await waitFor(() => {
    expect(alert.parentElement).toHaveFocus();
  });
});

test("a form stays while its request runs, and no other one opens", async () => {
  const other = lesson({ id: "l-2", startsAt: TUESDAY + 48 * HOUR });
  routes.set(LESSONS, json([lesson(), other]));
  render(() => <MyLessons />);
  const [, second] = await screen.findAllByRole("button", { name: /^Cancel/u });
  await press(/^Cancel the lesson on Tuesday/u);
  const answer = held();
  routes.set(CANCEL, () => answer.promise);
  await press("Cancel lesson");
  await screen.findByRole("button", { name: "Cancelling…" });
  await press("Keep lesson");
  if (second) fireEvent.click(second);
  flush();
  expect(screen.getAllByRole("heading", { level: 4 })).toHaveLength(1);
  // A reload during the request doesn't comment on it either.
  routes.set(LESSONS, json([lesson({ changing: "cancel" }), other]));
  fireEvent.focus(window);
  await later(20);
  expect(screen.queryByText(/changed in the meantime/u)).toBeNull();
  answer.resolve(new Response(null, { status: 503 }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/can’t tell whether/u);
});

test("a cancelled lesson with a date ahead isn't called past", async () => {
  routes.set(LESSONS, json([lesson({ state: "cancelled", zoomUrl: null })]));
  render(() => <MyLessons />);
  expect(await screen.findByRole("heading", { name: "Past and cancelled lessons" })).toBeVisible();
});

test("reloading eases off, stops, and starts over when asked or when something changes", async () => {
  const waiting = lesson({ state: "holding", zoomUrl: null });
  routes.set(LESSONS, json([waiting, lesson({ id: "l-2", startsAt: TUESDAY + 48 * HOUR })]));
  render(() => (
    <main id="main-content" tabindex={-1}>
      <MyLessons />
    </main>
  ));
  await screen.findByText("Being confirmed");
  const count = () => sentTo(LESSONS).length - 1;
  await later(2 * MINUTE);
  const quick = count();
  expect(quick).toBeGreaterThanOrEqual(11);
  expect(quick).toBeLessThanOrEqual(12);
  await later(10 * MINUTE);
  expect(count() - quick).toBeGreaterThanOrEqual(9);
  expect(count() - quick).toBeLessThanOrEqual(11);
  expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  await later(10 * MINUTE);
  expect(await screen.findByText(/stopped checking/u)).toBeVisible();
  const stopped = count();
  await later(30 * MINUTE);
  expect(count()).toBe(stopped);
  await press("Check again");
  expect(screen.getByRole("main")).toHaveFocus();
  await later(10_000);
  expect(count()).toBe(stopped + 2);
  expect(screen.queryByText(/stopped checking/u)).toBeNull();
  // A new change after another pause.
  await later(25 * MINUTE);
  await screen.findByText(/stopped checking/u);
  routes.set(
    LESSONS,
    json([waiting, lesson({ id: "l-2", startsAt: TUESDAY + 48 * HOUR, changing: "cancel" })]),
  );
  fireEvent.focus(window);
  await waitFor(() => {
    expect(screen.queryByText(/stopped checking/u)).toBeNull();
  });
  const again = count();
  await later(10_000);
  expect(count()).toBe(again + 1);
}, 20_000);

test.each(["before", "after"])(
  "a lesson beyond the last bookable month can be moved, with the limit known %s opening",
  async (known) => {
    const april = lesson({ startsAt: at("2027-04-13T08:00Z") });
    free = [{ from: at("2027-02-02T09:00Z"), to: at("2027-02-02T09:00Z") }];
    const answer = held();
    const limit = { ...terms, lastStart: at("2027-02-20T00:00Z") };
    routes.set(TERMS, known === "before" ? json(limit) : () => answer.promise);
    routes.set(LESSONS, json([april]));
    render(() => <MyLessons />);
    await screen.findByRole("button", { name: /^Move/u });
    await later(20);
    await press(/^Move/u);
    if (known === "after") {
      expect(await screen.findByText("April 2027")).toBeVisible();
      answer.resolve(Response.json(limit));
    }
    expect(await screen.findByRole("radio", { name: "Tuesday 2 February 2027" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Next month" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await press("Previous month");
    expect(screen.getByText("January 2027")).toBeVisible();
  },
);

test("a picker beyond its limit still goes back", async () => {
  const [last, setLast] = createSignal<number>();
  const { choice } = showPicker({ near: at("2027-04-13T08:00Z"), last });
  await press("Previous month");
  expect(choice.month()).toBe("2027-03");
  setLast(at("2027-01-20T00:00Z"));
  flush();
  expect(choice.month()).toBe("2027-01");
});

test("the warning about a lost booking doesn't hide other messages", async () => {
  routes.set(BOOK, () => {
    routes.set(LESSONS, status(503));
    return new Response(null, { status: 503 });
  });
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  expect(await screen.findByText(/can’t tell whether/u)).toBeVisible();
  await screen.findByRole("button", { name: "Book lesson" });
  await pick("Thursday 14 January 2027");
  await press("Book lesson");
  expect(await screen.findByText("Choose a day and a time first.")).toBeVisible();
  expect(screen.getByText(/can’t tell whether/u)).toBeVisible();
});

test("a returning tab doesn't spoil the search for a lost booking", async () => {
  const slow = held();
  routes.set(BOOK, () => {
    routes.set(LESSONS, () => slow.promise);
    return new Response(null, { status: 503 });
  });
  render(() => <BookLesson />);
  await chooseTime();
  await press("Book lesson");
  await waitFor(() => {
    expect(sentTo(LESSONS)).toHaveLength(2);
  });
  const newer = held();
  routes.set(LESSONS, () => newer.promise);
  fireEvent.focus(window);
  // A real browser ends the older request at once.
  slow.resolve(new Response(null, { status: 503 }));
  await later(20);
  expect(screen.queryByText(/can’t tell whether/u)).toBeNull();
  newer.resolve(Response.json([lesson()]));
  expect(await screen.findByText(/^Booked: Tuesday 12 January 2027, 10:00/u)).toBeVisible();
  expect(sentTo(BOOK)).toHaveLength(1);
});

test("a lesson that was freed in another tab opens the booking page again", async () => {
  routes.set(PACKAGES, json([{ ...pack, available: 0 }]));
  render(() => <BookLesson />);
  const link = await screen.findByRole("link", { name: /See lesson packages/u });
  link.focus();
  // Without an answer nothing changes.
  routes.set(PACKAGES, status(503));
  fireEvent.focus(window);
  await later(20);
  expect(link).toHaveFocus();
  routes.set(PACKAGES, json([pack]));
  fireEvent.focus(window);
  expect(await screen.findByText("4 lessons")).toBeVisible();
  await waitFor(() => {
    expect(document.body).not.toHaveFocus();
  });
});

test("a task that fails unexpectedly gives its button back", async () => {
  const holder: { task?: ReturnType<typeof createTask> } = {};
  render(() => {
    holder.task = createTask();
    return null;
  });
  const { task } = holder;
  if (!task) throw new Error("No task");
  await expect(task.run(() => Promise.reject(new Error("broken")))).rejects.toThrow("broken");
  flush();
  expect(task.busy()).toBe(false);
  const next = vi.fn(() => Promise.resolve());
  await task.run(next);
  expect(next).toHaveBeenCalledOnce();
});

test("a session that ends during a booking leads to sign-in and nothing else", async () => {
  const problems: unknown[] = [];
  const note = (problem: unknown) => {
    problems.push(problem);
  };
  process.on("unhandledRejection", note);
  vi.spyOn(console, "error").mockImplementation(note);
  routes.set(BOOK, status(409));
  render(() => <BookLesson />);
  await chooseTime();
  routes.set(PACKAGES, status(401));
  await press("Book lesson");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  await later(50);
  expect(screen.queryByRole("button", { name: /^Book/u })).toBeNull();
  expect(problems).toEqual([]);
  process.off("unhandledRejection", note);
  vi.mocked(console.error).mockRestore();
});
