import type {
  FailureTag,
  PlannedDate,
  SeriesDraft,
  Warning,
  Weekly,
} from "@bubblychinese/contracts";
import { MAX_SERIES } from "@bubblychinese/contracts/booking";
import { createLeft, leaveIfEnded } from "@bubblychinese/portal";
import { createEffect, createMemo, createSignal, onSettled, untrack } from "solid-js";
import { clockAt, dayAt, momentsAt } from "../time";

const DAY_MS = 86_400_000;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5][05]$/u;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/u;

export const WEEKDAYS = [
  { value: 1, short: "Mon", plural: "Mondays", label: "Monday" },
  { value: 2, short: "Tue", plural: "Tuesdays", label: "Tuesday" },
  { value: 3, short: "Wed", plural: "Wednesdays", label: "Wednesday" },
  { value: 4, short: "Thu", plural: "Thursdays", label: "Thursday" },
  { value: 5, short: "Fri", plural: "Fridays", label: "Friday" },
  { value: 6, short: "Sat", plural: "Saturdays", label: "Saturday" },
  { value: 7, short: "Sun", plural: "Sundays", label: "Sunday" },
] as const;

const isRealDay = (day: string): boolean => {
  if (!DAY_RE.test(day)) return false;
  const parsed = Date.parse(day + "T00:00:00Z");
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
};

const addDays = (day: string, count: number): string =>
  new Date(Date.parse(day + "T00:00:00Z") + count * DAY_MS).toISOString().slice(0, 10);

export const isoWeekday = (day: string): number =>
  new Date(Date.parse(day + "T00:00:00Z")).getUTCDay() || 7;

const defaultFirstDay = (timezone: string): string => addDays(dayAt(Date.now(), timezone), 1);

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

// Every Tuesday and Thursday at 10:30
export function everyText(weekdays: readonly number[], time: string): string {
  const names = WEEKDAYS.filter(({ value }) => weekdays.includes(value)).map(({ label }) => label);
  const last = names.at(-1) ?? "";
  const days = names.length < 2 ? last : names.slice(0, -1).join(", ") + " and " + last;
  return `Every ${days} at ${time}`;
}

export type SeriesMode = "member" | "admin" | "rest";
type SeriesAnswer<T = readonly PlannedDate[]> =
  | { ok: true; dates: readonly PlannedDate[]; data: T }
  | { ok: false; failure: FailureTag; warnings?: readonly Warning[] };

type RuleResult =
  | { ok: true; weekly: Weekly; ruleDays: string[] }
  | {
      ok: false;
      field: "weekdays" | "time" | "firstDay" | "count" | "lastDay";
      message: string;
    };

interface SeriesPlannerInitial {
  firstDay?: string;
  weekdays?: readonly number[];
  time?: string;
  count?: number;
}

interface SeriesPlannerOptions<T = readonly PlannedDate[]> {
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

const emptySnapshot = <T>(): PlanSnapshot<T> => ({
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
