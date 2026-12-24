import type { AdminLesson, Today as TodayData } from "@bubblychinese/contracts";
import {
  createPrivate,
  createWatch,
  isUpcoming,
  LessonsPaused,
  LessonState,
  Notice,
  Unavailable,
} from "@bubblychinese/portal-ui";
import {
  BobaMascot,
  buttonClasses,
  dayAt,
  dayText,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, flush, For, Show, type Accessor, type ParentProps } from "solid-js";
import { adminClient } from "../client";
import { AttentionList, attentionId } from "./AttentionList";
import { PaymentMessage } from "./CopyMessage";
import { MarkButtons } from "./MarkButtons";
import { trialMessage } from "./messages";

const focusPage = () => {
  document.getElementById("main-content")?.focus();
};

function Group(props: ParentProps<{ id: string; title: string; hint?: string }>) {
  return (
    <section class="bc-lessons" aria-labelledby={props.id}>
      <h2 id={props.id}>{props.title}</h2>
      <Show when={props.hint}>{(hint) => <p>{hint()}</p>}</Show>
      {props.children}
    </section>
  );
}
const AllLessons = (props: { id: string }) => (
  <p>
    There are more. You find them under{" "}
    <a id={props.id + "-more"} href="/lessons">
      all lessons
    </a>
    .
  </p>
);

interface LessonGroupProps {
  // Begins the IDs of all links, because a lesson can be in several groups.
  id: string;
  title: string;
  hint?: string;
  lessons: readonly AdminLesson[];
  timezone: string;
  now: number;
  // Shown after the list if it was cut.
  more: JSX.Element | false;
  children?: (lesson: Accessor<AdminLesson>) => JSX.Element;
}
function LessonGroup(props: LessonGroupProps) {
  return (
    <Show when={props.lessons.length > 0}>
      <Group
        id={props.id}
        title={props.title}
        {...(props.hint === undefined ? {} : { hint: props.hint })}
      >
        <ul class="bc-lesson-list">
          <For each={props.lessons} keyed={(lesson) => lesson.id}>
            {(lesson) => (
              <li>
                <h3>
                  <a
                    id={props.id + "-" + lesson().id}
                    href={"/lessons/" + encodeURIComponent(lesson().id)}
                  >
                    <span>{lesson().name}</span>{" "}
                    {whenText(lesson().startsAt, lesson().endsAt, props.timezone)}
                  </a>
                </h3>
                <LessonState
                  lesson={lesson()}
                  upcoming={isUpcoming(lesson(), props.now)}
                  past="Not marked yet"
                />
                {props.children?.(lesson)}
              </li>
            )}
          </For>
        </ul>
        {props.more}
      </Group>
    </Show>
  );
}

const GROUPS = ["lessons", "toMark", "unpaidTrials", "outstanding", "suspended"] as const;

function Orders(props: { orders: ReturnType<typeof createOrders> }) {
  return (
    <>
      <Show when={props.orders.waiting() > 0}>
        <p class="bc-portal-form__links">
          <a id="students-orders" href="/orders">
            {props.orders.waiting() === 1
              ? "1 order is waiting for payment"
              : props.orders.waiting() + " orders are waiting for payment"}
          </a>
        </p>
      </Show>
      <Show when={props.orders.status() === "failed"}>
        <Notice tone="problem">
          <p>We couldn’t load the orders. Check your connection and try again.</p>
          <button
            id="today-orders-retry"
            type="button"
            class={buttonClasses({ variant: "secondary", size: "sm" })}
            onClick={() => {
              // The button goes, so the focus moves to the page.
              focusPage();
              void props.orders.refresh();
            }}
          >
            Try again
          </button>
        </Notice>
      </Show>
    </>
  );
}
function createOrders() {
  const orders = createPrivate(adminClient.orders);
  return {
    ...orders,
    waiting: () => orders.value()?.filter(({ state }) => state === "pending").length ?? 0,
  };
}

// What Ines has to do or know today.
export function Today() {
  const today = createPrivate(adminClient.today);
  const orders = createOrders();
  // What Ines has marked during this visit. It stays, so that she can correct it.
  const [marked, setMarked] = createSignal<ReadonlyMap<string, AdminLesson>>(new Map());
  const [now] = createSignal(() => {
    today.value();
    return Date.now();
  });
  const source = {
    status: today.status,
    reload: async () => {
      const [arrived] = await Promise.all([today.reload(), orders.reload()]);
      return arrived;
    },
  };
  const watch = createWatch(source, () => {
    const current = today.value();
    if (!current) return [];
    // These wait for Ines and not for Google.
    const unclear = new Set(
      current.attention.items.flatMap(({ kind, lesson }) =>
        kind === "unclear-event" && lesson ? [lesson.id] : [],
      ),
    );
    const all = GROUPS.flatMap((group) => current[group].items);
    return [...new Map(all.map((lesson) => [lesson.id, lesson])).values()].filter(
      ({ id }) => !unclear.has(id),
    );
  });
  const toMark = (current: TodayData) => {
    const all = new Map(current.toMark.items.map((lesson) => [lesson.id, lesson]));
    for (const [id, lesson] of marked()) all.set(id, lesson);
    return [...all.values()].toSorted((a, b) => a.startsAt - b.startsAt);
  };
  const isEmpty = (current: TodayData) =>
    GROUPS.every((group) => current[group].items.length === 0) &&
    current.attention.items.length === 0 &&
    marked().size === 0;

  // An answered entry goes, and the focus with it. It continues with the next one.
  const answered = async (id: string, resolved: boolean) => {
    const current = today.value();
    const own = document.getElementById(attentionId(id))?.closest("li");
    const focused = document.activeElement;
    const holds = focused === document.body || own?.contains(focused) === true;
    const index = current?.attention.items.findIndex((entry) => entry.id === id) ?? -1;
    const next = resolved
      ? (current?.attention.items[index + 1] ?? current?.attention.items[index - 1])?.id
      : id;
    if (resolved && current) {
      const items = current.attention.items.filter((entry) => entry.id !== id);
      today.put({ ...current, attention: { ...current.attention, items } });
    } else await today.reload();
    flush();
    if (holds) {
      const heading = next === undefined ? null : document.getElementById(attentionId(next));
      if (heading) heading.focus();
      else focusPage();
    }
    if (resolved) void today.reload();
  };

  return (
    <Show
      when={today.value()}
      fallback={<Unavailable status={today.status()} retry={today.refresh} />}
    >
      {(current) => (
        <>
          <p class="bc-lessons__note">
            {dayText(dayAt(now(), current().timezone))}. All times are in{" "}
            {timezoneText(current().timezone)}.
          </p>
          <LessonsPaused lessons={watch} />
          <Show when={isEmpty(current()) && orders.status() === "ready" && orders.waiting() === 0}>
            <div class="bc-today__empty">
              <BobaMascot mood="happy" size={120} />
              <p>You have no lessons today, and nothing is waiting for you. Enjoy your day!</p>
            </div>
          </Show>
          <Show when={current().attention.items.length > 0}>
            <Group id="today-attention" title="Needs your attention">
              <AttentionList
                entries={current().attention.items}
                timezone={current().timezone}
                onAnswered={(id, resolved) => void answered(id, resolved)}
                onRefused={() => void today.reload()}
              />
              <Show when={current().attention.more}>
                <p>There are more. They appear here once these are done.</p>
              </Show>
            </Group>
          </Show>
          <LessonGroup
            id="today-lessons"
            title="Today’s lessons"
            lessons={current().lessons.items}
            timezone={current().timezone}
            now={now()}
            more={current().lessons.more && <AllLessons id="today-lessons" />}
          >
            {(lesson) => (
              <Show when={lesson().zoomUrl}>
                {(url) => (
                  <a
                    id={"today-zoom-" + lesson().id}
                    href={url()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="bc-lesson-list__zoom"
                  >
                    Open Zoom <span aria-hidden="true">↗</span>
                    {/* A name alone would make two lessons sound alike. */}
                    <span class="bc-visually-hidden">for the lesson with {lesson().name}</span>
                  </a>
                )}
              </Show>
            )}
          </LessonGroup>
          <LessonGroup
            id="today-mark"
            title="Lessons to mark"
            hint="Did they take place? You can correct it at any time."
            lessons={toMark(current())}
            timezone={current().timezone}
            now={now()}
            more={
              current().toMark.more && (
                <p>There are more. They appear here once these are marked.</p>
              )
            }
          >
            {(lesson) => (
              <MarkButtons
                lesson={lesson()}
                about={
                  "for " +
                  lesson().name +
                  " on " +
                  dayText(dayAt(lesson().startsAt, current().timezone))
                }
                onMarked={(next) => {
                  setMarked((before) => new Map(before).set(next.id, next));
                  void today.reload();
                }}
                onRefused={() => void today.reload()}
              />
            )}
          </LessonGroup>
          <LessonGroup
            id="today-trials"
            title="Unpaid trial lessons"
            hint="Once the money has arrived, open the lesson to record it."
            lessons={current().unpaidTrials.items}
            timezone={current().timezone}
            now={now()}
            more={
              current().unpaidTrials.more && (
                <p>There are more. They appear here once these are settled.</p>
              )
            }
          >
            {(lesson) => (
              <PaymentMessage
                id={"today-trial-" + lesson().id}
                method={lesson().paymentMethod}
                instructions={lesson().instructions}
                email={lesson().email}
                about={"for " + lesson().name}
                text={(method) => trialMessage(lesson(), method)}
              />
            )}
          </LessonGroup>
          <LessonGroup
            id="today-outstanding"
            title="Lessons without payment"
            hint="No package pays for these. Open a lesson to settle its payment."
            lessons={current().outstanding.items}
            timezone={current().timezone}
            now={now()}
            more={
              current().outstanding.more && (
                <p>There are more. They appear here once these are settled.</p>
              )
            }
          />
          <LessonGroup
            id="today-suspended"
            title="Lessons of suspended students"
            hint="They can’t sign in, but these lessons are still booked. Open a lesson to cancel it."
            lessons={current().suspended.items}
            timezone={current().timezone}
            now={now()}
            more={current().suspended.more && <AllLessons id="today-suspended" />}
          />
          <Orders orders={orders} />
        </>
      )}
    </Show>
  );
}
