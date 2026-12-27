import type { Lesson } from "@bubblychinese/contracts";
import { Badge, type BadgeTone } from "../components/Badge";
import { dayAt, dayText, timezoneText } from "../time";
import { webAddress } from "@bubblychinese/portal/client";
import { DayLeaf, LessonTime } from "./DayLeaf";
import { isUpcoming } from "@bubblychinese/portal";
import type { JSX } from "@solidjs/web";
import { For, Show, type Accessor } from "solid-js";

const NAMES: Record<Lesson["kind"], string> = {
  call: "Free call",
  trial: "Trial lesson",
  lesson: "",
};

function standing(
  lesson: Lesson,
  upcoming: boolean,
  past: string,
): { tone: BadgeTone; text: string } {
  const { state, outcome, changing } = lesson;
  if (changing === "cancel") return { tone: "mango", text: "Cancellation being confirmed" };
  if (changing === "move") return { tone: "mango", text: "New time being confirmed" };
  if (state === "holding") return { tone: "mango", text: "Being confirmed" };
  if (state === "failed") return { tone: "caramel", text: "Couldn’t be confirmed" };
  if (outcome === "late") return { tone: "coral", text: "Cancelled and used up" };
  if (state === "cancelled") return { tone: "caramel", text: "Cancelled" };
  if (outcome === "attended") return { tone: "matcha", text: "Attended" };
  if (outcome === "missed") return { tone: "coral", text: "Missed" };
  return upcoming ? { tone: "matcha", text: "Booked" } : { tone: "caramel", text: past };
}

// Kind and state, as badges beside each other.
export function LessonState(props: {
  lesson: Lesson;
  upcoming: boolean;
  // What a lesson is called that is over and has no result.
  past?: string;
}) {
  const state = () => standing(props.lesson, props.upcoming, props.past ?? "Past");
  return (
    <p class="bc-lesson-list__state">
      <Show when={NAMES[props.lesson.kind]}>{(name) => <span>{name()}</span>}</Show>
      <Badge tone={state().tone}>{state().text}</Badge>
      <Show when={props.lesson.outstanding}>
        <Badge tone="mango">Payment open</Badge>
      </Show>
    </p>
  );
}

interface LessonListProps<T extends Lesson> {
  lessons: readonly T[];
  // All times are shown in this one.
  timezone: string;
  // Divides what is coming from what was.
  now: number;
  // What can be done with an upcoming lesson. It stays open while the list reloads.
  children?: (lesson: Accessor<T>) => JSX.Element;
  // For Ines: a page with more about each lesson, which then also has the Zoom link.
  link?: (lesson: T) => { href: string; name: string | null };
  past?: string;
}

export function LessonList<T extends Lesson>(props: LessonListProps<T>) {
  const upcoming = () =>
    props.lessons
      .filter((lesson) => isUpcoming(lesson, props.now))
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const past = () =>
    props.lessons
      .filter((lesson) => !isUpcoming(lesson, props.now))
      .toSorted((a, b) => b.startsAt - a.startsAt);
  const Time = (row: { lesson: T }) => (
    <LessonTime
      startsAt={row.lesson.startsAt}
      endsAt={row.lesson.endsAt}
      timezone={props.timezone}
    />
  );
  const Row = (row: { lesson: T; upcoming: boolean; children?: JSX.Element }) => (
    <li>
      <DayLeaf startsAt={row.lesson.startsAt} timezone={props.timezone} past={!row.upcoming} />
      <div class="bc-lesson-list__text">
        <h3>
          <Show when={props.link?.(row.lesson)} fallback={<Time lesson={row.lesson} />}>
            {(link) => (
              <a id={"lesson-link-" + row.lesson.id} href={link().href}>
                <Show when={link().name}>{(name) => <>{name()} </>}</Show>
                <Time lesson={row.lesson} />
              </a>
            )}
          </Show>
        </h3>
        <LessonState
          lesson={row.lesson}
          upcoming={row.upcoming}
          {...(props.past === undefined ? {} : { past: props.past })}
        />
      </div>
      <div class="bc-lesson-list__more">
        <div class="bc-lesson-list__buttons">
          <Show when={props.link === undefined && webAddress(row.lesson.zoomUrl)}>
            {(url) => (
              <a
                id={"lesson-zoom-" + row.lesson.id}
                href={url()}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-lesson-list__zoom"
              >
                Open Zoom <span aria-hidden="true">↗</span>
                <span class="bc-visually-hidden">
                  for {dayText(dayAt(row.lesson.startsAt, props.timezone))}
                </span>
              </a>
            )}
          </Show>
          {row.children}
        </div>
      </div>
    </li>
  );
  return (
    <div class="bc-columns">
      <div class="bc-column bc-column--wide">
        {" "}
        <section class="bc-lessons" aria-labelledby="lessons-upcoming">
          <h2 id="lessons-upcoming">Upcoming lessons</h2>
          <Show when={props.lessons.length > 0}>
            <p>Times are shown in {timezoneText(props.timezone)}.</p>
          </Show>
          <Show when={upcoming().length > 0} fallback={<p>No upcoming lessons.</p>}>
            <ul class="bc-lesson-list" aria-label="Upcoming lessons">
              <For each={upcoming()} keyed={(lesson) => lesson.id}>
                {(lesson) => (
                  <Row lesson={lesson()} upcoming>
                    {props.children?.(lesson)}
                  </Row>
                )}
              </For>
            </ul>
          </Show>
        </section>
      </div>
      <div class="bc-column">
        <Show when={past().length > 0}>
          <section class="bc-lessons" aria-labelledby="lessons-past">
            <h2 id="lessons-past">Past and cancelled lessons</h2>
            <ul class="bc-lesson-list" aria-label="Past and cancelled lessons">
              <For each={past()} keyed={(lesson) => lesson.id}>
                {(lesson) => <Row lesson={lesson()} upcoming={false} />}
              </For>
            </ul>
          </section>
        </Show>
      </div>
    </div>
  );
}
