import { createCached, createWatch, isUpcoming } from "@bubblychinese/portal";
import {
  DayLeaf,
  LessonsPaused,
  LessonState,
  LessonTime,
  Unavailable,
} from "@bubblychinese/ui/portal";
import { buttonClasses, dayAt, dayText, detectTimezone, timezoneText } from "@bubblychinese/ui";
import { portalClient, webAddress } from "@bubblychinese/portal/client";
import { createMemo, Show } from "solid-js";

export function NextLesson() {
  const timezone = detectTimezone();
  const lessons = createCached(["lessons"], portalClient.lessons);
  const watch = createWatch(lessons, () => lessons.value() ?? []);
  const upcoming = createMemo(() => {
    const list = lessons.value();
    if (!list) return [];
    const now = Date.now();
    return list
      .filter((lesson) => isUpcoming(lesson, now))
      .toSorted((a, b) => a.startsAt - b.startsAt);
  });
  const next = () => upcoming()[0];
  const moreCount = () => Math.max(0, upcoming().length - 1);

  return (
    <section class="bc-portal-section bc-next-lesson" aria-labelledby="home-next-lesson">
      <div class="bc-next-lesson__head">
        <h2 id="home-next-lesson">Next lesson</h2>
        <Show when={lessons.value()}>
          <a id="home-all-lessons" href="/lessons" class="bc-text-button">
            All lessons
          </a>
        </Show>
      </div>
      <Show
        when={lessons.value()}
        fallback={<Unavailable status={lessons.status()} retry={lessons.refresh} />}
      >
        <LessonsPaused lessons={watch} />
        <Show
          when={next()}
          fallback={
            <>
              <p>No upcoming lesson booked.</p>
              <div class="bc-portal-actions">
                <a
                  id="home-next-book"
                  href="/book"
                  class={buttonClasses({ variant: "coral", size: "md" })}
                >
                  Book your next lesson
                </a>
              </div>
            </>
          }
        >
          {(lesson) => (
            <>
              <p class="bc-next-lesson__meta">Times are shown in {timezoneText(timezone)}.</p>
              <div class="bc-next-lesson__row">
                <DayLeaf startsAt={lesson().startsAt} timezone={timezone} />
                <div class="bc-next-lesson__info">
                  <h3 class="bc-next-lesson__when">
                    <LessonTime
                      startsAt={lesson().startsAt}
                      endsAt={lesson().endsAt}
                      timezone={timezone}
                    />
                  </h3>
                  <LessonState lesson={lesson()} upcoming />
                </div>
              </div>
              <Show when={Boolean(webAddress(lesson().zoomUrl)) || moreCount() > 0}>
                <div class="bc-portal-actions">
                  <Show when={webAddress(lesson().zoomUrl)}>
                    {(url) => (
                      <a
                        id="home-next-zoom"
                        href={url()}
                        target="_blank"
                        rel="noopener noreferrer"
                        class={buttonClasses({ variant: "coral", size: "md" })}
                      >
                        Open Zoom <span aria-hidden="true">↗</span>
                        <span class="bc-visually-hidden">
                          for {dayText(dayAt(lesson().startsAt, timezone))}
                        </span>
                      </a>
                    )}
                  </Show>
                  <Show when={moreCount() > 0}>
                    <p class="bc-next-lesson__meta">And {moreCount()} more upcoming.</p>
                  </Show>
                </div>
              </Show>
            </>
          )}
        </Show>
      </Show>
    </section>
  );
}
