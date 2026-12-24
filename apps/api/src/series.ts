import {
  LESSON_MINUTES,
  STEP_MS,
  WARNINGS,
  type FailureTag,
  type LessonKind,
  type PlannedDate,
  type Range,
  type SeriesDraft,
  type Warning,
  type Weekly,
} from "@bubblychinese/contracts";
import { dayAt, spanOf } from "./academyTime";
import { possibleStarts } from "./availability";
import { Failure } from "./failure";
import {
  isImpossible,
  isTooClose,
  lengthOf,
  openFor,
  requireAccepted,
  rulesAgainst,
  takenNear,
  type Academy,
} from "./freeTimes";
import type { ApiEnv } from "./index";
import type { Ledger } from "./packages";
import { expandWeekly, ruleStart, type RuleDate } from "./weekly";

const KIND: LessonKind = "lesson";
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const CHOICES = 12;
// Choices lie on the full and half hours of the student's clock.
const CHOICE_MS = 30 * 60_000;

// What pays for a lesson on one date.
export interface Cover {
  packageId: string | null;
  outstanding: boolean;
  // Set if nothing covers the date although something should. The failure of a single booking.
  lacks: "Validation" | "Conflict" | null;
  // Only for Ines: what else she has to confirm.
  warnings: readonly Warning[];
}
export interface Survey {
  studentId: string;
  // Ines may overrule everything but another lesson.
  mayOverrule: boolean;
  // Asked once for each date that can be booked, in the order of time.
  cover: (startsAt: number) => Cover;
  // Whether a start that isn't free may be replaced by this one, as far as packages go.
  mayChoose: (startsAt: number) => boolean;
  // Lessons whose times don't count as taken, because they change.
  moving?: readonly string[];
  // Times that lessons of the series still hold while they change, as far as they keep this start
  // from being booked. Null: a date without a start.
  leaving?: (startsAt: number | null) => readonly Range[];
  // Starts that stay as they are. Only the other dates of the series matter for them.
  kept?: ReadonlySet<number>;
}
export interface SurveyedDate {
  startsAt: number | null;
  status: PlannedDate["status"];
  // What a booking of this date would answer, whatever Ines confirms.
  failure: FailureTag | null;
  warnings: Warning[];
  packageId: string | null;
  outstanding: boolean;
}

// A series as somebody asks for it.
export interface Draft {
  weekly: Weekly;
  timezone: string;
  dates: readonly RuleDate[];
  // For each date. Null: none is chosen.
  starts: readonly (number | null)[];
  // Whether the starts were chosen, or are just those of the rule.
  chosen: boolean;
}
// Finds the day of each start. Throws Validation for one on another day, or a second one.
export function readDraft({ weekly, timezone, starts }: SeriesDraft): Draft {
  const dates = expandWeekly(weekly, timezone);
  const draft = { weekly, timezone, dates };
  if (starts === null)
    return { ...draft, starts: dates.map((date) => ruleStart(date)), chosen: false };
  const found = new Map<RuleDate, number>();
  for (const start of starts) {
    const date =
      dates.find(({ instants }) => instants.includes(start)) ??
      dates.find(
        // A clock is never two days away from UTC, and asking it takes time.
        ({ day }) =>
          Math.abs(start - Date.parse(day)) < 2 * DAY_MS && day === dayAt(start, timezone),
      );
    if (!date || found.has(date)) throw new Failure("Validation");
    found.set(date, start);
  }
  return { ...draft, starts: dates.map((date) => found.get(date) ?? null), chosen: true };
}

// The time on each date that has something in it, from the database and from Google.
type Taken = Awaited<ReturnType<typeof takenNear>>;
function takenOn(
  env: ApiEnv,
  academy: Academy,
  dates: readonly RuleDate[],
  moving: readonly string[] | undefined,
): Promise<Taken> {
  const midnights = dates.map(({ day }) => Date.parse(day));
  // Wide enough for the day in every timezone. Nothing that is over matters.
  const from = Math.max(Math.min(...midnights) - 14 * HOUR_MS, env.now());
  const to = Math.max(...midnights) + 38 * HOUR_MS;
  return from < to
    ? takenNear(env, academy, { from, to }, moving)
    : Promise.resolve({ lessons: [], busy: [] });
}

function judge(
  env: ApiEnv,
  academy: Academy,
  survey: Survey,
  startsAt: number,
  taken: Taken,
  others: readonly Range[],
): SurveyedDate {
  const { studentId, mayOverrule } = survey;
  const refused = (status: SurveyedDate["status"], failure: FailureTag): SurveyedDate => ({
    startsAt,
    status,
    failure,
    warnings: [],
    packageId: null,
    outstanding: false,
  });
  const held = survey.leaving?.(startsAt) ?? [];
  if (isTooClose(KIND, startsAt, [...others, ...held])) return refused("lesson", "Conflict");
  const isKept = survey.kept?.has(startsAt) === true;
  if (!isKept && isImpossible(env, startsAt)) return refused("outside", "Validation");
  const against = isKept ? [] : rulesAgainst(env, academy, KIND, startsAt);
  if (against.length > 0 && !mayOverrule) return refused("outside", "Validation");
  const close = taken.lessons.filter((lesson) => !isKept && isTooClose(KIND, startsAt, [lesson]));
  if (close.length > 0)
    return refused(
      close.some((each) => each.studentId === studentId) ? "lesson" : "taken",
      "Conflict",
    );
  const isBusy = !isKept && isTooClose(KIND, startsAt, taken.busy);
  if (isBusy && !mayOverrule) return refused("taken", "Conflict");
  const cover = survey.cover(startsAt);
  if (cover.lacks !== null && !mayOverrule) return refused("no-lesson", cover.lacks);
  const status = [
    ["outside", against.length > 0],
    ["taken", isBusy],
    ["no-lesson", cover.lacks !== null],
  ] as const;
  return {
    startsAt,
    status: status.find(([, applies]) => applies)?.[0] ?? "free",
    failure: null,
    warnings: [
      ...against,
      ...(isBusy ? (["appointment"] as const) : []),
      ...(cover.lacks === null ? [] : (["no-lesson"] as const)),
      ...cover.warnings,
    ],
    packageId: cover.packageId,
    outstanding: cover.outstanding,
  };
}

const OPEN: SurveyedDate = {
  startsAt: null,
  status: "skipped",
  failure: null,
  warnings: [],
  packageId: null,
  outstanding: false,
};
const lessonAt = (startsAt: number): Range => ({ from: startsAt, to: startsAt + lengthOf(KIND) });

// Looks at every date of a series the way a booking of a single lesson would, but reads everything
// at once. Planning and booking share this, so what one offers the other accepts.
async function surveyDates(
  env: ApiEnv,
  academy: Academy,
  survey: Survey,
  { dates, starts }: Draft,
): Promise<{ found: SurveyedDate[]; taken: Taken }> {
  const taken = await takenOn(env, academy, dates, survey.moving);
  const before: Range[] = [];
  const found = starts.map((startsAt) => {
    if (startsAt === null) return OPEN;
    const date = judge(env, academy, survey, startsAt, taken, before);
    before.push(lessonAt(startsAt));
    return date;
  });
  return { found, taken };
}

export interface NewLesson {
  startsAt: number;
  packageId: string | null;
}
// Throws what a single booking would, or names every warning Ines hasn't accepted.
export async function checkDates(
  env: ApiEnv,
  academy: Academy,
  survey: Survey,
  draft: Draft,
  accepted: readonly Warning[],
): Promise<{ lessons: NewLesson[]; warnings: Warning[] }> {
  const { found } = await surveyDates(env, academy, survey, draft);
  const failures = found.flatMap(({ failure }) => (failure === null ? [] : [failure]));
  if (failures.includes("Validation")) throw new Failure("Validation");
  if (failures.length > 0) throw new Failure("Conflict");
  const warnings = WARNINGS.filter((warning) =>
    found.some((date) => date.warnings.includes(warning)),
  );
  requireAccepted(warnings, accepted);
  const lessons = found.flatMap(({ startsAt, packageId }) =>
    startsAt === null ? [] : [{ startsAt, packageId }],
  );
  return { lessons, warnings };
}

// Some possible starts, near a wanted time.
function near(
  free: readonly Range[],
  wanted: number,
  midnight: number,
  mayChoose: Survey["mayChoose"],
): number[] {
  const starts = new Set<number>();
  for (const { from, to } of free) {
    starts.add(Math.min(Math.max(Math.round(wanted / STEP_MS) * STEP_MS, from), to));
    const first = midnight + Math.ceil((from - midnight) / CHOICE_MS) * CHOICE_MS;
    for (let start = first; start <= to; start += CHOICE_MS) starts.add(start);
  }
  return [...starts]
    .filter((start) => mayChoose(start))
    .toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b)
    .slice(0, CHOICES)
    .toSorted((a, b) => a - b);
}

// Writes nothing.
export async function planDates(
  env: ApiEnv,
  academy: Academy,
  survey: Survey,
  draft: Draft,
): Promise<PlannedDate[]> {
  const { weekly, timezone, dates, starts, chosen } = draft;
  const { found, taken } = await surveyDates(env, academy, survey, draft);
  const choicesOn = ({ day, instants }: RuleDate, own: number | null): number[] => {
    const span = spanOf(day, "00:00", "24:00", timezone);
    const others = starts.flatMap((start) =>
      start === null || start === own ? [] : [lessonAt(start)],
    );
    const close = [
      ...others,
      ...(survey.leaving?.(own) ?? []),
      ...taken.lessons,
      ...taken.busy,
    ].filter(({ from, to }) => to > span.from - DAY_MS && from < span.to + DAY_MS);
    // A day ends with its last start. The lesson may go on past midnight.
    const open = openFor(env, academy, KIND, { from: span.from, to: span.to - STEP_MS });
    const free = possibleStarts(open, close, LESSON_MINUTES[KIND]);
    const isFree = (start: number) => free.some(({ from, to }) => start >= from && start <= to);
    const twice =
      instants.length === 2
        ? instants.filter((start) => isFree(start) && survey.mayChoose(start))
        : [];
    const wanted = instants[0] ?? spanOf(day, weekly.time, weekly.time, timezone).from;
    return twice.length > 0 ? twice : near(free, wanted, span.from, survey.mayChoose);
  };
  return dates.map((date, index) => {
    const { startsAt, status, warnings, outstanding } = found[index] ?? OPEN;
    const isOpen = !chosen && startsAt === null;
    const replaceable = isOpen || !["free", "no-lesson", "skipped"].includes(status);
    return {
      day: date.day,
      startsAt,
      status: isOpen ? "clock-change" : status,
      choices: replaceable ? choicesOn(date, startsAt) : [],
      outstanding,
      warnings,
    };
  });
}

// Pays for new lessons. For those who may owe lessons, nothing is lacking without a package.
export const coverNew =
  (ledger: Ledger, mayOwe: boolean) =>
  (startsAt: number): Cover => {
    const { packageId, lacks } = ledger.take(startsAt);
    return {
      packageId,
      outstanding: packageId === null,
      lacks: mayOwe ? null : lacks,
      warnings: [],
    };
  };
