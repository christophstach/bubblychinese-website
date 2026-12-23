import type { Lesson } from "@bubblychinese/contracts";
import { createEffect, createMemo, onSettled } from "solid-js";
import type { Result } from "./client";
import { createPrivate } from "./private";

const RELOAD_MS = 10_000;

// Google hasn't confirmed the booking or a change yet.
export const isSettling = ({ state, changing }: Lesson): boolean =>
  state === "holding" || changing !== null;

export const isUpcoming = ({ state, endsAt }: Lesson, now: number): boolean =>
  (state === "holding" || state === "booked") && endsAt > now;

// Lessons that reload every ten seconds while one of them is settling, and when the tab returns.
export function createLessons(load: (signal: AbortSignal) => Promise<Result<Lesson[]>>) {
  const lessons = createPrivate(load);
  const settling = createMemo(() => lessons.value()?.some((lesson) => isSettling(lesson)) ?? false);
  createEffect(
    () => settling(),
    (active) => {
      if (!active) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let left = false;
      // Waits for each answer, so slow ones don't cancel each other.
      const next = () => {
        timer = setTimeout(() => {
          void lessons.reload().then(() => {
            if (!left) next();
          });
        }, RELOAD_MS);
      };
      next();
      return () => {
        left = true;
        clearTimeout(timer);
      };
    },
  );
  const look = () => {
    if (lessons.status() === "ready") void lessons.reload();
  };
  onSettled(() => {
    window.addEventListener("focus", look);
    return () => {
      window.removeEventListener("focus", look);
    };
  });
  return {
    ...lessons,
    byId: (id: string) => lessons.value()?.find((lesson) => lesson.id === id),
    // Shows a lesson as an answer gave it, before the list is read again.
    update: (lesson: Lesson) => {
      const others = (lessons.value() ?? []).filter(({ id }) => id !== lesson.id);
      lessons.put([...others, lesson]);
    },
  };
}
