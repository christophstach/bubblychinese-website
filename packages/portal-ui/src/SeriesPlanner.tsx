import type {
  DateStatus,
  FailureTag,
  PlannedDate,
  SeriesDraft,
  Warning,
  Weekly,
} from "@bubblychinese/contracts";
import { MAX_SERIES } from "@bubblychinese/contracts/booking";
import {
  Badge,
  buttonClasses,
  ChoiceField,
  clockAt,
  dayAt,
  dayText,
  momentsAt,
  momentText,
  Notice,
  timezoneText,
  type BadgeTone,
} from "@bubblychinese/ui";
import {
  createEffect,
  createMemo,
  createSignal,
  flush,
  For,
  onSettled,
  Show,
  untrack,
} from "solid-js";
import { createLeft, leaveIfEnded } from "./session";
import { failureMessage } from "./messages";

const DAY_MS = 86_400_000;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5][05]$/u;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/u;

const WEEKDAYS = [
  { value: 1, short: "Mon", plural: "Mondays", label: "Monday" },
  { value: 2, short: "Tue", plural: "Tuesdays", label: "Tuesday" },
  { value: 3, short: "Wed", plural: "Wednesdays", label: "Wednesday" },
  { value: 4, short: "Thu", plural: "Thursdays", label: "Thursday" },
  { value: 5, short: "Fri", plural: "Fridays", label: "Friday" },
  { value: 6, short: "Sat", plural: "Saturdays", label: "Saturday" },
  { value: 7, short: "Sun", plural: "Sundays", label: "Sunday" },
] as const;

const WARNING_LABELS: Record<Warning, string> = {
  "outside-hours": "Outside your hours",
  notice: "Shorter than your notice",
  horizon: "Further ahead than students can book",
  appointment: "Overlaps something in your calendar",
  "no-lesson": "No package covers it",
  late: "Too late for the student to move",
};

const STATUS_BADGES: Record<DateStatus, { tone: BadgeTone; label: string }> = {
  free: { tone: "matcha", label: "Free" },
  taken: { tone: "coral", label: "Taken" },
  lesson: { tone: "coral", label: "Lesson clash" },
  outside: { tone: "caramel", label: "Outside hours" },
  "clock-change": { tone: "mango", label: "Clock change" },
  "no-lesson": { tone: "mango", label: "No lesson left" },
  skipped: { tone: "caramel", label: "Skipped" },
};

const isRealDay = (day: string): boolean => {
  if (!DAY_RE.test(day)) return false;
  const parsed = Date.parse(day + "T00:00:00Z");
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
};

const addDays = (day: string, count: number): string =>
  new Date(Date.parse(day + "T00:00:00Z") + count * DAY_MS).toISOString().slice(0, 10);

export const isoWeekday = (day: string): number =>
  new Date(Date.parse(day + "T00:00:00Z")).getUTCDay() || 7;

export const defaultFirstDay = (timezone: string): string =>
  addDays(dayAt(Date.now(), timezone), 1);

function expandRuleDays(weekly: Weekly): string[] {
  const last = "lastDay" in weekly.end ? weekly.end.lastDay : null;
  const limit = "count" in weekly.end ? weekly.end.count : MAX_SERIES + 1;
  const days: string[] = [];
  for (let midnight = Date.parse(weekly.firstDay + "T00:00:00Z"); ; midnight += DAY_MS) {
    const day = new Date(midnight).toISOString().slice(0, 10);
    if (last === null ? days.length >= limit : day > last) break;
    const weekday = new Date(midnight).getUTCDay() || 7;
    if (!weekly.weekdays.includes(weekday)) continue;
    days.push(day);
    if (days.length > MAX_SERIES) break;
  }
  return days;
}

function nextRuleDay(afterDay: string, weekdays: readonly number[]): string {
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = addDays(afterDay, offset);
    if (weekdays.includes(isoWeekday(candidate))) return candidate;
  }
  return addDays(afterDay, 7);
}

const isBookable = (date: PlannedDate, mode: SeriesMode): boolean =>
  date.status === "free" || (mode !== "member" && date.warnings.length > 0);

function describeRule(weekly: Weekly): string {
  const names = weekly.weekdays
    .toSorted((a, b) => a - b)
    .map((day) => WEEKDAYS.find((entry) => entry.value === day)?.plural ?? "");
  const daysLabel =
    names.length <= 1
      ? (names[0] ?? "")
      : names.slice(0, -1).join(", ") + " and " + (names.at(-1) ?? "");
  const endLabel =
    "count" in weekly.end
      ? weekly.end.count + (weekly.end.count === 1 ? " lesson" : " lessons")
      : "until " + dayText(weekly.end.lastDay);
  return `${daysLabel} at ${weekly.time}, ${endLabel}`;
}

// Every Tuesday and Thursday at 10:30
export function everyText(weekdays: readonly number[], time: string): string {
  const names = WEEKDAYS.filter(({ value }) => weekdays.includes(value)).map(({ label }) => label);
  const last = names.at(-1) ?? "";
  const days = names.length < 2 ? last : names.slice(0, -1).join(", ") + " and " + last;
  return `Every ${days} at ${time}`;
}

export type SeriesMode = "member" | "admin" | "rest";
export type SeriesAnswer<T = readonly PlannedDate[]> =
  | { ok: true; dates: readonly PlannedDate[]; data: T }
  | { ok: false; failure: FailureTag; warnings?: readonly Warning[] };

type RuleResult =
  | { ok: true; weekly: Weekly; ruleDays: string[] }
  | {
      ok: false;
      field: "weekdays" | "time" | "firstDay" | "count" | "lastDay";
      message: string;
    };

export interface SeriesPlannerInitial {
  firstDay?: string;
  weekdays?: readonly number[];
  time?: string;
  count?: number;
}

export interface SeriesPlannerOptions<T = readonly PlannedDate[]> {
  timezone: () => string;
  mode: SeriesMode;
  enabled?: () => boolean;
  // Changing this (e.g. selected student) resets choices and re-plans.
  scope?: () => string;
  initial?: SeriesPlannerInitial;
  // The first lesson, if it is chosen elsewhere. It sets the first day, the time and one weekday.
  // Nothing is planned until there is one.
  first?: () => number | undefined;
  load: (draft: SeriesDraft, signal: AbortSignal) => Promise<SeriesAnswer<T>>;
  // Fires when the user changes a rule field, timezone, skip, or replacement time (not on reload).
  onUserChange?: () => void;
}

interface PlanSnapshot<T> {
  status: "idle" | "loading" | "ready" | "failed" | "conflict";
  failure: FailureTag | undefined;
  dates: readonly PlannedDate[];
  data: T | undefined;
  draft: SeriesDraft | undefined;
}

const emptySnapshot = <T,>(): PlanSnapshot<T> => ({
  status: "idle",
  failure: undefined,
  dates: [],
  data: undefined,
  draft: undefined,
});

function sortUnique(values: readonly number[]): number[] {
  return [...new Set(values)].toSorted((a, b) => a - b);
}

interface RuleState {
  weekdays: number[];
  time: string;
  firstDay: string;
  endMode: "count" | "lastDay";
  countText: string;
  lastDay: string;
}

function validateRule(state: RuleState): RuleResult {
  const days = state.weekdays;
  if (days.length === 0)
    return { ok: false, field: "weekdays", message: "Choose at least one day." };
  const clock = state.time;
  if (!TIME_RE.test(clock)) {
    if (clock === "") return { ok: false, field: "time", message: "Enter a time." };
    return {
      ok: false,
      field: "time",
      message: "Lessons start in five-minute steps, such as 10:00 or 10:05.",
    };
  }
  const start = state.firstDay;
  if (!isRealDay(start)) {
    return {
      ok: false,
      field: "firstDay",
      message: start === "" ? "Enter a first day." : "Check the first day.",
    };
  }
  if (state.endMode === "count") {
    const raw = state.countText.trim();
    const count = /^\d+$/u.test(raw) ? Number(raw) : Number.NaN;
    if (!Number.isInteger(count) || count < 1 || count > MAX_SERIES) {
      return {
        ok: false,
        field: "count",
        message: `Choose between 1 and ${MAX_SERIES} lessons.`,
      };
    }
    const weekly: Weekly = { weekdays: days, time: clock, firstDay: start, end: { count } };
    return { ok: true, weekly, ruleDays: expandRuleDays(weekly) };
  }
  const end = state.lastDay;
  if (!isRealDay(end)) {
    return {
      ok: false,
      field: "lastDay",
      message: end === "" ? "Enter an end date." : "Check the end date.",
    };
  }
  if (end < start) {
    return {
      ok: false,
      field: "lastDay",
      message: "The end date must be on or after the first day.",
    };
  }
  const weekly: Weekly = { weekdays: days, time: clock, firstDay: start, end: { lastDay: end } };
  const ruleDays = expandRuleDays(weekly);
  if (ruleDays.length === 0) {
    return {
      ok: false,
      field: "lastDay",
      message: "No selected weekday falls between those dates.",
    };
  }
  if (ruleDays.length > MAX_SERIES) {
    return {
      ok: false,
      field: "lastDay",
      message: `Choose an end date that gives at most ${MAX_SERIES} lessons.`,
    };
  }
  return { ok: true, weekly, ruleDays };
}

export function createSeriesPlanner<T = readonly PlannedDate[]>(options: SeriesPlannerOptions<T>) {
  const initialZone = untrack(options.timezone);
  const initialDay = options.initial?.firstDay ?? defaultFirstDay(initialZone);
  const initialWeekdays = options.initial?.weekdays
    ? sortUnique(options.initial.weekdays)
    : [isoWeekday(initialDay)];
  const initialCount = options.initial?.count ?? 4;
  const initialTime = options.initial?.time ?? "10:00";
  const initialLast =
    expandRuleDays({
      weekdays: initialWeekdays,
      time: initialTime,
      firstDay: initialDay,
      end: { count: initialCount },
    }).at(-1) ?? initialDay;

  // SolidJS 2 updates signals asynchronously, so handlers read this copy directly.
  let ruleState: RuleState = {
    weekdays: initialWeekdays,
    time: initialTime,
    firstDay: initialDay,
    endMode: "count",
    countText: String(initialCount),
    lastDay: initialLast,
  };
  const [ruleShown, setRuleShown] = createSignal<RuleState>(ruleState);
  const setRule = (patch: Partial<RuleState>) => {
    ruleState = { ...ruleState, ...patch };
    setRuleShown(ruleState);
  };
  const [openDay, setOpenDay] = createSignal<string>();
  const [snapshot, setSnapshot] = createSignal<PlanSnapshot<T>>(emptySnapshot());

  // Selections tied to the current rule. Null means follow the rule's own instants.
  let explicit: number[] | null = null;
  const [explicitStarts, setExplicitStarts] = createSignal<number[] | null>(null);
  const setExplicit = (next: number[] | null) => {
    explicit = next;
    setExplicitStarts(next);
  };
  let chosenByDay = new Map<string, number>();
  let skippedDays = new Set<string>();
  let clockDates = new Map<string, PlannedDate>();
  let running: AbortController | undefined;
  let requestSeq = 0;
  const left = createLeft();
  // These change often without a new value, and every change would plan anew.
  const zone = createMemo(() => options.timezone());
  const first = createMemo(() => options.first?.());
  const enabled = () =>
    (options.enabled?.() ?? true) && (options.first === undefined || first() !== undefined);
  // While true, dates around a change of the clocks are still on their way.
  let restoring = false;
  // The weekday of the first lesson.
  const [firstWeekday, setFirstWeekday] = createSignal<number>();
  let followed: number | undefined;
  const follow = (start: number, timezone: string) => {
    const firstDay = dayAt(start, timezone);
    const weekday = isoWeekday(firstDay);
    const others =
      followed === undefined ? [] : ruleState.weekdays.filter((day) => day !== followed);
    followed = weekday;
    setFirstWeekday(weekday);
    setRule({
      firstDay,
      time: clockAt(start, timezone).slice(0, 5),
      weekdays: sortUnique([...others, weekday]),
    });
  };

  const validRule = createMemo<RuleResult>(() => validateRule(ruleShown()));

  const abortRunning = () => {
    restoring = false;
    running?.abort();
    running = undefined;
  };

  const applyAnswer = (
    draft: SeriesDraft,
    answer: SeriesAnswer<T>,
    preserveClock: boolean,
  ): "ready" | "failed" | "conflict" => {
    if (!answer.ok) {
      leaveIfEnded(answer.failure);
      const nextStatus = answer.failure === "Conflict" ? "conflict" : "failed";
      setSnapshot({
        status: nextStatus,
        failure: answer.failure,
        dates: [],
        data: undefined,
        draft: undefined,
      });
      return nextStatus;
    }
    if (draft.starts === null) {
      chosenByDay = new Map();
      clockDates = new Map();
      for (const date of answer.dates) {
        if (date.startsAt !== null) chosenByDay.set(date.day, date.startsAt);
        else if (date.status === "clock-change") clockDates.set(date.day, date);
      }
    }
    const dates = answer.dates.map((date) => {
      if (!preserveClock || date.status !== "skipped" || skippedDays.has(date.day)) return date;
      return clockDates.get(date.day) ?? date;
    });
    const resolvedStarts = sortUnique(
      dates.flatMap((date) => (date.startsAt === null ? [] : [date.startsAt])),
    );
    setSnapshot({
      status: "ready",
      failure: undefined,
      dates,
      data: answer.data,
      draft: { ...draft, starts: resolvedStarts },
    });
    return "ready";
  };

  const executePlan = async (
    draft: SeriesDraft,
    preserveClock: boolean,
  ): Promise<"ready" | "failed" | "conflict" | "unknown"> => {
    abortRunning();
    const controller = new AbortController();
    running = controller;
    requestSeq += 1;
    const seq = requestSeq;
    setSnapshot((prev) => ({
      status: "loading",
      failure: undefined,
      dates: prev.dates,
      data: undefined,
      draft: undefined,
    }));
    const answer = await options.load(draft, controller.signal);
    if (controller.signal.aborted || seq !== requestSeq || left()) return "unknown";
    running = undefined;
    return applyAnswer(draft, answer, preserveClock);
  };

  const resetAndPlan = (timezone = untrack(options.timezone)) => {
    setExplicit(null);
    setOpenDay(undefined);
    chosenByDay = new Map();
    skippedDays = new Set();
    clockDates = new Map();
    abortRunning();
    setSnapshot(emptySnapshot<T>());
    if (!untrack(enabled)) return;
    const rule = validateRule(ruleState);
    if (!rule.ok) return;
    void executePlan({ timezone, weekly: rule.weekly, starts: null }, false);
  };

  const replanWithCurrent = (): Promise<"ready" | "failed" | "conflict" | "unknown"> => {
    if (!untrack(enabled)) return Promise.resolve("unknown");
    const rule = validateRule(ruleState);
    if (!rule.ok) return Promise.resolve("unknown");
    const currentStarts = explicit ?? untrack(snapshot).draft?.starts ?? null;
    return executePlan(
      { timezone: untrack(options.timezone), weekly: rule.weekly, starts: currentStarts },
      explicit !== null,
    );
  };

  const commitExplicit = (starts: number[]) => {
    const sorted = sortUnique(starts);
    setExplicit(sorted);
    const rule = validateRule(ruleState);
    if (!untrack(enabled) || !rule.ok) return;
    void executePlan(
      { timezone: untrack(options.timezone), weekly: rule.weekly, starts: sorted },
      true,
    );
  };

  const restoreClockDays = async (weekly: Weekly, daysToRestore: readonly string[]) => {
    abortRunning();
    restoring = true;
    const controller = new AbortController();
    running = controller;
    requestSeq += 1;
    const seq = requestSeq;
    setSnapshot((prev) => ({
      status: "loading",
      failure: undefined,
      dates: prev.dates,
      data: undefined,
      draft: undefined,
    }));
    const timezone = untrack(options.timezone);
    const probe = await options.load({ timezone, weekly, starts: null }, controller.signal);
    if (controller.signal.aborted || seq !== requestSeq || left()) return;
    restoring = false;
    if (!probe.ok) {
      running = undefined;
      applyAnswer({ timezone, weekly, starts: null }, probe, false);
      return;
    }
    for (const day of daysToRestore) {
      const found = probe.dates.find((date) => date.day === day);
      if (found && found.status === "clock-change") clockDates.set(day, found);
      else if (found && found.startsAt !== null) chosenByDay.set(day, found.startsAt);
    }
    const nextStarts = sortUnique([...chosenByDay.values()]);
    setExplicit(nextStarts);
    const answer = await options.load({ timezone, weekly, starts: nextStarts }, controller.signal);
    if (controller.signal.aborted || seq !== requestSeq || left()) return;
    running = undefined;
    applyAnswer({ timezone, weekly, starts: nextStarts }, answer, true);
  };

  let started = false;
  createEffect(
    () => ({
      enabled: enabled(),
      timezone: zone(),
      scope: options.scope?.() ?? "",
      first: first(),
    }),
    (current) => {
      if (!current.enabled) {
        if (started && options.first) options.onUserChange?.();
        abortRunning();
        setSnapshot(emptySnapshot<T>());
        return;
      }
      if (started) options.onUserChange?.();
      started = true;
      untrack(() => {
        if (current.first !== undefined) follow(current.first, current.timezone);
        resetAndPlan(current.timezone);
      });
      return abortRunning;
    },
  );

  onSettled(() => abortRunning);

  const editRule = (patch: Partial<RuleState>) => {
    options.onUserChange?.();
    setRule(patch);
    resetAndPlan();
  };

  const activeDates = createMemo(() =>
    snapshot().dates.filter((date) => date.status !== "skipped"),
  );
  const bookableDates = createMemo(() =>
    activeDates().filter((date) => isBookable(date, options.mode)),
  );
  const hasBlocked = createMemo(() =>
    activeDates().some((date) => !isBookable(date, options.mode)),
  );
  const canSubmit = createMemo(
    () =>
      enabled() &&
      snapshot().status === "ready" &&
      snapshot().draft !== undefined &&
      validRule().ok &&
      !hasBlocked() &&
      bookableDates().length > 0,
  );
  const canAddWeek = createMemo(() => {
    const rule = validRule();
    if (!enabled() || !rule.ok) return false;
    return rule.ruleDays.length < MAX_SERIES;
  });

  // Changes only when the user edits the request, never on a reload of the same draft.
  const draftKey = createMemo(() => {
    if (!enabled()) return "disabled";
    const rule = validRule();
    if (!rule.ok) return "invalid " + options.timezone();
    const starts = explicitStarts();
    return JSON.stringify({
      timezone: options.timezone(),
      weekly: rule.weekly,
      starts: starts ?? "rule",
    });
  });

  // Plans a longer or shorter series without touching the dates that stay.
  const resize = (before: readonly string[], nextWeekly: Weekly) => {
    const after = expandRuleDays(nextWeekly);
    for (const day of before) {
      if (!after.includes(day)) {
        chosenByDay.delete(day);
        skippedDays.delete(day);
        clockDates.delete(day);
      }
    }
    const timezone = untrack(options.timezone);
    const clockNewDays: string[] = [];
    for (const day of after.filter((entry) => !before.includes(entry))) {
      const instants = momentsAt(day, nextWeekly.time, timezone);
      if (instants.length === 1 && instants[0] !== undefined) chosenByDay.set(day, instants[0]);
      else clockNewDays.push(day);
    }
    if (clockNewDays.length > 0) {
      void restoreClockDays(nextWeekly, clockNewDays);
      return;
    }
    commitExplicit([...chosenByDay.values()]);
  };

  const addWeek = (syncCount: (value: string) => void, syncLastDay: (value: string) => void) => {
    const rule = validateRule(ruleState);
    if (
      !untrack(enabled) ||
      untrack(snapshot).status !== "ready" ||
      !rule.ok ||
      rule.ruleDays.length >= MAX_SERIES
    )
      return;
    options.onUserChange?.();
    let nextWeekly: Weekly;
    if (ruleState.endMode === "count") {
      const nextCount = rule.ruleDays.length + 1;
      setRule({ countText: String(nextCount) });
      syncCount(String(nextCount));
      nextWeekly = { ...rule.weekly, end: { count: nextCount } };
    } else {
      const last = rule.ruleDays.at(-1) ?? rule.weekly.firstDay;
      const nextLast = nextRuleDay(last, rule.weekly.weekdays);
      setRule({ lastDay: nextLast });
      syncLastDay(nextLast);
      nextWeekly = { ...rule.weekly, end: { lastDay: nextLast } };
    }
    resize(rule.ruleDays, nextWeekly);
  };

  // Like editing the number, but what was chosen or skipped on the other dates stays.
  const setCount = (count: number) => {
    const rule = validateRule(ruleState);
    if (count < 1 || count > MAX_SERIES || restoring) return;
    if (rule.ok && rule.ruleDays.length === count) return;
    // Right after a choice, the answer is still on its way, but the choices are known.
    const isKnown = explicit !== null || untrack(snapshot).status === "ready";
    if (!untrack(enabled) || !rule.ok || !isKnown) {
      editRule({ countText: String(count) });
      return;
    }
    options.onUserChange?.();
    setRule({ countText: String(count) });
    resize(rule.ruleDays, { ...rule.weekly, end: { count } });
  };

  const skipDay = (day: string) => {
    if (untrack(snapshot).status !== "ready") return;
    options.onUserChange?.();
    chosenByDay.delete(day);
    skippedDays.add(day);
    clockDates.delete(day);
    if (untrack(openDay) === day) setOpenDay(undefined);
    commitExplicit([...chosenByDay.values()]);
  };

  const includeDay = (day: string) => {
    if (untrack(snapshot).status !== "ready") return;
    const rule = validateRule(ruleState);
    if (!rule.ok) return;
    options.onUserChange?.();
    skippedDays.delete(day);
    const instants = momentsAt(day, rule.weekly.time, untrack(options.timezone));
    if (instants.length === 1 && instants[0] !== undefined) {
      chosenByDay.set(day, instants[0]);
      commitExplicit([...chosenByDay.values()]);
      return;
    }
    void restoreClockDays(rule.weekly, [day]);
  };

  const chooseTime = (day: string, start: number) => {
    if (untrack(snapshot).status !== "ready") return;
    options.onUserChange?.();
    chosenByDay.set(day, start);
    skippedDays.delete(day);
    clockDates.delete(day);
    setOpenDay(undefined);
    commitExplicit([...chosenByDay.values()]);
  };

  const toggleWeekday = (weekday: number) => {
    // The first lesson is on this one.
    if (options.first && weekday === followed) return;
    const next = ruleState.weekdays.includes(weekday)
      ? ruleState.weekdays.filter((day) => day !== weekday)
      : sortUnique([...ruleState.weekdays, weekday]);
    editRule({ weekdays: next });
  };

  const changeEndMode = (next: "count" | "lastDay") => {
    if (next === ruleState.endMode) return;
    if (next === "lastDay") {
      const rule = validateRule(ruleState);
      const last = rule.ok ? rule.ruleDays.at(-1) : undefined;
      editRule({ endMode: next, ...(last === undefined ? {} : { lastDay: last }) });
      return;
    }
    editRule({ endMode: next });
  };

  const currentRule = () => {
    const rule = validRule();
    return rule.ok ? rule.weekly : undefined;
  };

  return {
    mode: options.mode,
    timezone: options.timezone,
    enabled,
    weekdays: () => ruleShown().weekdays,
    toggleWeekday,
    time: () => ruleShown().time,
    setTime: (value: string) => {
      editRule({ time: value });
    },
    firstDay: () => ruleShown().firstDay,
    setFirstDay: (value: string) => {
      editRule({ firstDay: value });
    },
    endMode: () => ruleShown().endMode,
    changeEndMode,
    countText: () => ruleShown().countText,
    setCountText: (value: string) => {
      editRule({ countText: value });
    },
    lastDay: () => ruleShown().lastDay,
    setLastDay: (value: string) => {
      editRule({ lastDay: value });
    },
    validRule,
    currentRule,
    status: () => snapshot().status,
    failure: () => snapshot().failure,
    dates: () => snapshot().dates,
    data: () => snapshot().data,
    currentDraft: () => snapshot().draft,
    draftKey,
    bookableCount: () => bookableDates().length,
    hasBlocked,
    canSubmit,
    canAddWeek,
    openDay,
    setOpenDay,
    addWeek,
    setCount,
    firstWeekday,
    skipDay,
    includeDay,
    chooseTime,
    reload: replanWithCurrent,
    reset: () => {
      options.onUserChange?.();
      resetAndPlan();
    },
  };
}

export type SeriesPlannerState<T = readonly PlannedDate[]> = ReturnType<
  typeof createSeriesPlanner<T>
>;

function detailText(date: PlannedDate, mode: SeriesMode): string | undefined {
  if (date.status === "clock-change")
    return "The clocks change on this day. Choose a time or skip it.";
  if (date.status === "lesson")
    return mode === "member"
      ? "Another lesson is at this time or less than 15 minutes away."
      : "This student already has a lesson then, or less than 15 minutes away.";
  if (date.status === "taken")
    return date.warnings.length > 0
      ? "Your calendar has something else then. You can confirm to book over it, pick another time, or skip it."
      : "This time isn’t free.";
  if (date.status === "outside")
    return date.warnings.length > 0
      ? date.warnings.map((warning) => WARNING_LABELS[warning]).join(". ") + "."
      : "Outside booking hours, too soon, too far ahead, or already over.";
  if (date.status === "no-lesson")
    return mode === "member"
      ? "No package covers this date."
      : "No package covers this date. Confirm to leave payment open.";
  if (date.status === "free" && date.warnings.length > 0)
    return date.warnings.map((warning) => WARNING_LABELS[warning]).join(". ") + ".";
  return undefined;
}

function planFailureMessage(failure: FailureTag | undefined, mode: SeriesMode): string {
  if (failure === "Validation")
    return mode === "rest"
      ? "Check the weekly rule and try again. None of the dates can be planned as entered."
      : "Check the weekly rule and try again.";
  if (failure === "Forbidden")
    return mode === "member"
      ? "You can’t book weekly lessons right now."
      : "This student can’t be booked right now.";
  if (failure === "NotFound") {
    if (mode === "rest") return "This lesson couldn’t be found. Go back to All lessons and reload.";
    if (mode === "admin") return "This student couldn’t be found. Go back to Students and reload.";
    return "We couldn’t find your booking details. Reload and try again.";
  }
  if (failure === "Throttled") return failureMessage(failure);
  return "We can’t show free times right now. Please try again in a little while.";
}

function planConflictMessage(mode: SeriesMode): string {
  if (mode === "rest")
    return "This series can’t be changed right now. Another change may still be open in Google Calendar, or a lesson has already started. Reload, wait a moment, or check Today.";
  if (mode === "admin")
    return "We couldn’t check dates for this student right now. Reload and try again, or check the student’s page.";
  return "We couldn’t check those dates right now. Please try again in a little while.";
}

const isRetryablePlanFailure = (failure: FailureTag | undefined): boolean =>
  failure !== "Validation" && failure !== "Forbidden" && failure !== "NotFound";

function focusElement(elementId: string) {
  flush();
  document.getElementById(elementId)?.focus();
}

interface PlannerPartProps<T> {
  // The id of the whole planner. It can take the focus.
  id: string;
  planner: SeriesPlannerState<T>;
}

export function WeekdayChoice<T = readonly PlannedDate[]>(props: PlannerPartProps<T>) {
  const planner = () => props.planner;
  const id = () => props.id;
  const problem = () => {
    const rule = planner().validRule();
    return !rule.ok && rule.field === "weekdays" ? rule.message : undefined;
  };
  return (
    <fieldset
      class="bc-series__group"
      aria-describedby={problem() === undefined ? undefined : id() + "-weekdays-error"}
    >
      <legend class="bc-field__label">Days</legend>
      <div class="bc-series__weekdays">
        <For each={WEEKDAYS}>
          {(weekday) => (
            <label class="bc-series__weekday">
              <input
                id={id() + "-weekday-" + weekday.value}
                type="checkbox"
                aria-label={weekday.label}
                checked={planner().weekdays().includes(weekday.value)}
                disabled={planner().firstWeekday() === weekday.value}
                onChange={() => {
                  planner().toggleWeekday(weekday.value);
                }}
              />
              <span aria-hidden="true">{weekday.short}</span>
            </label>
          )}
        </For>
      </div>
      <Show when={problem()}>
        {(message) => (
          <p id={id() + "-weekdays-error"} role="alert" class="bc-field__error">
            {message()}
          </p>
        )}
      </Show>
    </fieldset>
  );
}

// Why the dates can't be shown.
export function PlanProblem<T = readonly PlannedDate[]>(props: PlannerPartProps<T>) {
  const planner = () => props.planner;
  const id = () => props.id;
  return (
    <>
      <Show when={planner().status() === "failed"}>
        <Notice tone={isRetryablePlanFailure(planner().failure()) ? "waiting" : "problem"}>
          <p>{planFailureMessage(planner().failure(), planner().mode)}</p>
          <Show when={isRetryablePlanFailure(planner().failure())}>
            <button
              id={id() + "-plan-retry"}
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm" })}
              onClick={() => {
                void planner().reload();
                focusElement(id());
              }}
            >
              Try again
            </button>
          </Show>
        </Notice>
      </Show>

      <Show when={planner().status() === "conflict"}>
        <Notice tone="problem">
          <p>{planConflictMessage(planner().mode)}</p>
        </Notice>
      </Show>
    </>
  );
}

export function SeriesPlanner<T = readonly PlannedDate[]>(props: {
  id: string;
  planner: SeriesPlannerState<T>;
  // Shown alongside student times when they differ.
  teachingTimezone?: string;
  // Lets a parent show its own notice instead of duplicating a plan error.
  suppressNotice?: boolean;
}) {
  const planner = () => props.planner;
  const id = () => props.id;
  let countInput: HTMLInputElement | undefined;
  let lastDayInput: HTMLInputElement | undefined;
  const ruleError = () => {
    const rule = planner().validRule();
    return rule.ok ? undefined : rule;
  };
  const showTeacherTime = () =>
    props.teachingTimezone !== undefined && props.teachingTimezone !== planner().timezone();

  return (
    <fieldset id={id()} tabindex={-1} class="bc-series">
      <legend class="bc-visually-hidden">Weekly schedule</legend>
      <p class="bc-field__hint">
        Weekly days and times are in {timezoneText(planner().timezone())}.
      </p>
      <WeekdayChoice id={id()} planner={planner()} />

      <div class="bc-hours__range">
        <div class="bc-field">
          <label for={id() + "-time"} class="bc-field__label">
            Time
          </label>
          <input
            id={id() + "-time"}
            type="time"
            step={300}
            defaultValue={planner().time()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "time" ? "true" : undefined}
            aria-describedby={ruleError()?.field === "time" ? id() + "-time-error" : undefined}
            onInput={(event) => {
              planner().setTime(event.currentTarget.value);
            }}
          />
          <Show when={ruleError()?.field === "time" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-time-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>

        <div class="bc-field">
          <label for={id() + "-first-day"} class="bc-field__label">
            First day
          </label>
          <input
            id={id() + "-first-day"}
            type="date"
            defaultValue={planner().firstDay()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "firstDay" ? "true" : undefined}
            aria-describedby={
              ruleError()?.field === "firstDay" ? id() + "-first-day-error" : undefined
            }
            onInput={(event) => {
              planner().setFirstDay(event.currentTarget.value);
            }}
          />
          <Show when={ruleError()?.field === "firstDay" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-first-day-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>
      </div>

      <ChoiceField
        id={id() + "-end-mode"}
        name={id() + "-end-mode"}
        legend="How long?"
        value={planner().endMode()}
        options={[
          { value: "count", label: "By lesson count" },
          { value: "lastDay", label: "By end date" },
        ]}
        onChoose={(value) => {
          planner().changeEndMode(value === "lastDay" ? "lastDay" : "count");
        }}
      />

      <Show
        when={planner().endMode() === "count"}
        fallback={
          <div class="bc-field">
            <label for={id() + "-last-day"} class="bc-field__label">
              End date
            </label>
            <input
              id={id() + "-last-day"}
              type="date"
              defaultValue={planner().lastDay()}
              class="bc-field__input"
              aria-invalid={ruleError()?.field === "lastDay" ? "true" : undefined}
              aria-describedby={
                ruleError()?.field === "lastDay" ? id() + "-last-day-error" : undefined
              }
              ref={(element) => {
                lastDayInput = element;
              }}
              onInput={(event) => {
                planner().setLastDay(event.currentTarget.value);
              }}
            />
            <Show when={ruleError()?.field === "lastDay" ? ruleError()?.message : undefined}>
              {(message) => (
                <p id={id() + "-last-day-error"} role="alert" class="bc-field__error">
                  {message()}
                </p>
              )}
            </Show>
          </div>
        }
      >
        <div class="bc-field">
          <label for={id() + "-count"} class="bc-field__label">
            Number of lessons
          </label>
          <input
            id={id() + "-count"}
            type="number"
            inputmode="numeric"
            min={1}
            max={MAX_SERIES}
            defaultValue={planner().countText()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "count" ? "true" : undefined}
            aria-describedby={
              id() +
              "-count-hint" +
              (ruleError()?.field === "count" ? " " + id() + "-count-error" : "")
            }
            ref={(element) => {
              countInput = element;
            }}
            onInput={(event) => {
              planner().setCountText(event.currentTarget.value);
            }}
          />
          <p id={id() + "-count-hint"} class="bc-field__hint">
            Up to {MAX_SERIES} dates, including any you skip.
          </p>
          <Show when={ruleError()?.field === "count" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-count-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>
      </Show>

      <Show when={planner().currentRule()}>
        {(rule) => <p class="bc-series__summary">{describeRule(rule())}</p>}
      </Show>

      <Show when={planner().enabled() && planner().validRule().ok}>
        <Show when={planner().status() === "loading" && planner().dates().length === 0}>
          <output class="bc-picker__note">Checking dates…</output>
        </Show>

        <Show when={!props.suppressNotice}>
          <PlanProblem id={id()} planner={planner()} />
        </Show>

        <Show when={planner().dates().length > 0}>
          <div
            class="bc-series__dates"
            aria-busy={planner().status() === "loading" ? "true" : undefined}
          >
            <ul class="bc-series__list" aria-label="Planned lessons">
              <For each={planner().dates()} keyed={(date) => date.day}>
                {(dateAccessor) => {
                  const date = () => dateAccessor();
                  const badge = () => STATUS_BADGES[date().status];
                  const detail = () => detailText(date(), planner().mode);
                  const isOpen = () =>
                    planner().openDay() === date().day || date().status === "clock-change";
                  return (
                    <li id={id() + "-row-" + date().day} tabindex={-1} class="bc-series__row">
                      <div class="bc-series__row-head">
                        <div class="bc-series__when">
                          <strong>{dayText(date().day)}</strong>
                          <Show when={date().startsAt}>
                            {(start) => (
                              <span class="bc-series__clock">
                                {clockAt(start(), planner().timezone())}
                                <Show when={showTeacherTime() && props.teachingTimezone}>
                                  {(teacherZone) => (
                                    <span class="bc-series__teacher">
                                      {" "}
                                      ({momentText(start(), teacherZone())},{" "}
                                      {timezoneText(teacherZone())})
                                    </span>
                                  )}
                                </Show>
                              </span>
                            )}
                          </Show>
                        </div>
                        <div class="bc-series__badges">
                          <Badge tone={badge().tone}>{badge().label}</Badge>
                          <Show when={date().outstanding && date().status !== "no-lesson"}>
                            <Badge tone="mango">Payment open</Badge>
                          </Show>
                          <Show when={date().status === "free" && date().warnings.length > 0}>
                            <Badge tone="mango">Needs confirmation</Badge>
                          </Show>
                        </div>
                      </div>

                      <Show when={detail()}>
                        {(text) => <p class="bc-field__hint">{text()}</p>}
                      </Show>

                      <div class="bc-portal-actions">
                        <Show when={date().status === "skipped"}>
                          <button
                            id={id() + "-include-" + date().day}
                            type="button"
                            class={buttonClasses({ variant: "secondary", size: "sm" })}
                            aria-disabled={planner().status() === "loading" ? "true" : undefined}
                            onClick={() => {
                              planner().includeDay(date().day);
                              focusElement(id() + "-row-" + date().day);
                            }}
                          >
                            Include
                          </button>
                        </Show>
                        <Show when={date().status !== "skipped"}>
                          <Show
                            when={date().choices.length > 0 && date().status !== "clock-change"}
                          >
                            <button
                              id={id() + "-other-" + date().day}
                              type="button"
                              class={buttonClasses({ variant: "secondary", size: "sm" })}
                              aria-disabled={planner().status() === "loading" ? "true" : undefined}
                              aria-expanded={planner().openDay() === date().day ? "true" : "false"}
                              onClick={() => {
                                if (planner().status() === "loading") return;
                                const next =
                                  planner().openDay() === date().day ? undefined : date().day;
                                planner().setOpenDay(next);
                                if (next !== undefined)
                                  focusElement(id() + "-choices-" + date().day);
                              }}
                            >
                              Other time
                            </button>
                          </Show>
                          <button
                            id={id() + "-skip-" + date().day}
                            type="button"
                            class="bc-text-button"
                            aria-disabled={planner().status() === "loading" ? "true" : undefined}
                            onClick={() => {
                              planner().skipDay(date().day);
                              focusElement(id() + "-row-" + date().day);
                            }}
                          >
                            Skip
                          </button>
                        </Show>
                      </div>

                      <Show when={isOpen() && date().choices.length > 0}>
                        <fieldset
                          id={id() + "-choices-" + date().day}
                          tabindex={-1}
                          class="bc-series__choices"
                        >
                          <legend class="bc-field__label">
                            Other times on {dayText(date().day)}
                          </legend>
                          <div class="bc-picker__times">
                            <For each={date().choices}>
                              {(choice) => (
                                <label class="bc-picker__option bc-picker__option--time">
                                  <input
                                    id={id() + "-choice-" + choice}
                                    type="radio"
                                    name={id() + "-choice-" + date().day}
                                    aria-label={clockAt(choice, planner().timezone())}
                                    onChange={() => {
                                      planner().chooseTime(date().day, choice);
                                      focusElement(id() + "-row-" + date().day);
                                    }}
                                  />
                                  <span aria-hidden="true">
                                    {clockAt(choice, planner().timezone())}
                                  </span>
                                </label>
                              )}
                            </For>
                          </div>
                          <Show when={date().status !== "clock-change"}>
                            <button
                              id={id() + "-choices-close-" + date().day}
                              type="button"
                              class="bc-text-button"
                              onClick={() => {
                                planner().setOpenDay(undefined);
                                focusElement(id() + "-other-" + date().day);
                              }}
                            >
                              Keep current time
                            </button>
                          </Show>
                        </fieldset>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
            <div class="bc-portal-actions">
              <button
                id={id() + "-add-week"}
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                disabled={!planner().canAddWeek() ? true : undefined}
                aria-disabled={planner().status() === "loading" ? "true" : undefined}
                onClick={() => {
                  planner().addWeek(
                    (value) => {
                      if (countInput) countInput.value = value;
                    },
                    (value) => {
                      if (lastDayInput) lastDayInput.value = value;
                    },
                  );
                }}
              >
                Add a week
              </button>
            </div>
          </div>
        </Show>
      </Show>
    </fieldset>
  );
}
