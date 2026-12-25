import type { Lesson } from "@bubblychinese/contracts";
import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import type { createPrivate } from "./private";

const MINUTE_MS = 60_000;
// Google mostly answers at once. The API gives up after 15 minutes.
const QUICK_MS = 2 * MINUTE_MS;
const LIMIT_MS = 20 * MINUTE_MS;
const delayAfter = (waited: number) => (waited < QUICK_MS ? 10_000 : MINUTE_MS);

// Enough to tell whether something is still open.
export type Settling = Pick<Lesson, "id" | "state" | "changing">;
// Google hasn't confirmed the booking or a change yet.
export const isSettling = ({ state, changing }: Settling): boolean =>
  state === "holding" || changing !== null;

export const isUpcoming = ({ state, endsAt }: Lesson, now: number): boolean =>
  (state === "holding" || state === "booked") && endsAt > now;

interface Source {
  reload: () => Promise<boolean>;
  status: () => string;
}
// Reads the source again when the tab returns, and by itself while one of the lessons is settling:
// less often after two minutes, and no more after 20.
export function createWatch(source: Source, lessons: () => readonly Settling[]) {
  const [paused, setPaused] = createSignal(false);
  const [round, setRound] = createSignal(0);
  // What is settling, as text, so that an equal answer starts nothing.
  const settling = createMemo(() =>
    lessons()
      .filter((lesson) => isSettling(lesson))
      .map(({ id, changing }) => id + " " + (changing ?? "book"))
      .toSorted()
      .join("\n"),
  );
  let known = new Set<string>();
  let since = 0;
  createEffect(
    () => ({ entries: settling(), round: round() }),
    ({ entries }) => {
      setPaused(false);
      const current = new Set(entries === "" ? [] : entries.split("\n"));
      // Something new starts over. Something that is settled now doesn't.
      if ([...current].some((entry) => !known.has(entry))) since = Date.now();
      known = current;
      if (current.size === 0) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let left = false;
      // Waits for each answer, so slow ones don't cancel each other.
      const next = () => {
        const waited = Date.now() - since;
        if (waited >= LIMIT_MS) {
          setPaused(true);
          return;
        }
        timer = setTimeout(() => {
          void source.reload().then(() => {
            if (!left) next();
          });
        }, delayAfter(waited));
      };
      next();
      return () => {
        left = true;
        clearTimeout(timer);
      };
    },
  );
  const look = () => {
    if (source.status() === "ready") void source.reload();
  };
  onSettled(() => {
    window.addEventListener("focus", look);
    return () => {
      window.removeEventListener("focus", look);
    };
  });
  return {
    // Whether it has stopped reloading although something is still settling.
    paused,
    resume: () => {
      known = new Set();
      setRound((count) => count + 1);
      void source.reload();
    },
  };
}
export type Watch = ReturnType<typeof createWatch>;

// Takes the lessons from createCached, or from createPrivate if no other page needs them.
export function createLessons<T extends Lesson>(
  lessons: ReturnType<typeof createPrivate<readonly T[]>>,
) {
  return {
    ...lessons,
    ...createWatch(lessons, () => lessons.value() ?? []),
    byId: (id: string) => lessons.value()?.find((lesson) => lesson.id === id),
    // Shows a lesson as an answer gave it, before the list is read again.
    update: (lesson: T) => {
      const others = (lessons.value() ?? []).filter(({ id }) => id !== lesson.id);
      lessons.put([...others, lesson]);
    },
  };
}
export type Lessons = ReturnType<typeof createLessons<Lesson>>;
