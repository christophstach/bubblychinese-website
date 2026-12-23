// Free of Effect, so browser code can import these without loading it.
export const LESSON_MINUTES = { call: 30, trial: 50, lesson: 50 } as const;
export type LessonKind = keyof typeof LESSON_MINUTES;
// Kept free between two lessons.
export const GAP_MS = 15 * 60_000;
// Lessons start on multiples of this.
export const STEP_MS = 5 * 60_000;
export const MAX_SERIES = 24;
// Both ends belong to it. Times are UTC milliseconds.
export interface Range {
  from: number;
  to: number;
}
