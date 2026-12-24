// Free of Effect, so browser code can import these without loading it.
export const LESSON_MINUTES = { call: 30, trial: 50, lesson: 50 } as const;
export type LessonKind = keyof typeof LESSON_MINUTES;
// Kept free between two lessons.
export const GAP_MS = 15 * 60_000;
// Lessons start on multiples of this.
export const STEP_MS = 5 * 60_000;
export const MAX_SERIES = 24;
// The longest range one request for free times may cover.
export const MAX_TIMES_MS = 31 * 86_400_000;
// Both ends belong to it. Times are UTC milliseconds.
export interface Range {
  from: number;
  to: number;
}
// What Ines confirms before she books or moves a lesson against her own rules.
// appointment: something else is in her calendar then, or too close. no-lesson: no package covers
// it, so it becomes outstanding. late: the student could no longer move it themselves.
export const WARNINGS = [
  "outside-hours",
  "notice",
  "horizon",
  "appointment",
  "no-lesson",
  "late",
] as const;
export type Warning = (typeof WARNINGS)[number];
