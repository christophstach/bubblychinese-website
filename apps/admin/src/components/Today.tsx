import type { AdminLesson, Expiring, Today as TodayData } from "@bubblychinese/contracts";
import { createCached, createWatch, expiryText, isUpcoming } from "@bubblychinese/portal";
import {
  DayLeaf,
  LessonsPaused,
  LessonState,
  LessonTime,
  Unavailable,
} from "@bubblychinese/ui/portal";
import { BobaMascot, buttonClasses, dayAt, dayText, Notice, timezoneText } from "@bubblychinese/ui";
import { webAddress } from "@bubblychinese/portal/client";
import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createSignal,
  flush,
  For,
  onSettled,
  Show,
  type Accessor,
  type ParentProps,
} from "solid-js";
import { adminClient } from "../client";
import { AttentionList, attentionId } from "./AttentionList";
import { PaymentMessage } from "./CopyMessage";
import { MarkButtons } from "./MarkButtons";
import { trialMessage } from "./messages";

const focusPage = () => {
  document.getElementById("main-content")?.focus();
};

const CHANGED = "This changed in the meantime. The page shows how it stands now.";
const NOTICE_ID = "today-notice";
const NOT_SAVED = "Your last press wasn’t saved. ";

// Stands outside the lists, because the row it is about is gone.
function LostRow(props: { text: string }) {
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    // Whoever went on somewhere else stays there.
    if (document.activeElement === document.body) box?.focus();
  });
  return (
    <div
      id={NOTICE_ID}
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Notice tone="problem">{props.text}</Notice>
    </div>
  );
}

// The part of a row that stays as long as the row does: its heading or the link in it.
const anchorOf = (row: Element) => row.querySelector("h3[id], h3 a")?.id ?? "";
interface Place {
  focused: Element;
  // Empty outside a row.
  row: string;
  // The rows after it, then those before it, the nearest first.
  others: string[];
}
// Where the focus is. Safari doesn't focus a button that is clicked, so the answered entry counts
// as focused if nothing else is.
function placeOf(answered: string | undefined): Place | undefined {
  const { activeElement: focused, body } = document;
  if (focused === null) return undefined;
  // A press that takes this message away happens somewhere else.
  const isFree = focused === body || focused.id === NOTICE_ID;
  const heading = answered === undefined ? null : document.getElementById(answered);
  const row = (isFree ? heading : focused)?.closest(".bc-lesson-list > li") ?? null;
  if (row === null)
    return isFree || !focused.closest("#main-content")
      ? undefined
      : { focused, row: "", others: [] };
  const rows = [...(row.parentElement?.children ?? [])].map((entry) => anchorOf(entry));
  const index = rows.indexOf(anchorOf(row));
  return {
    focused,
    row: anchorOf(row),
    others: [...rows.slice(index + 1), ...rows.slice(0, index).toReversed()],
  };
}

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
                <DayLeaf
                  startsAt={lesson().startsAt}
                  timezone={props.timezone}
                  past={!isUpcoming(lesson(), props.now)}
                />
                <div class="bc-lesson-list__text">
                  <h3>
                    <a
                      id={props.id + "-" + lesson().id}
                      href={"/lessons/" + encodeURIComponent(lesson().id)}
                    >
                      {lesson().name}{" "}
                      <LessonTime
                        startsAt={lesson().startsAt}
                        endsAt={lesson().endsAt}
                        timezone={props.timezone}
                      />
                    </a>
                  </h3>
                  <LessonState
                    lesson={lesson()}
                    upcoming={isUpcoming(lesson(), props.now)}
                    past="Not marked yet"
                  />
                </div>
                <div class="bc-lesson-list__more">
                  <div class="bc-lesson-list__buttons">{props.children?.(lesson)}</div>
                </div>
              </li>
            )}
          </For>
        </ul>
        {props.more}
      </Group>
    </Show>
  );
}

function ExpiringLessons(props: { items: readonly Expiring[]; more: boolean }) {
  return (
    <Show when={props.items.length > 0}>
      <Group
        id="today-expiring"
        title="Lessons that expire soon"
        hint="They aren’t booked yet. Open a student to see the package or change its last day."
      >
        <ul class="bc-lesson-list bc-attention">
          <For each={props.items} keyed={(entry) => entry.studentId + "-" + entry.lastDay}>
            {(entry) => (
              <li>
                <h3>
                  <a
                    id={"today-expiring-" + entry().studentId + "-" + entry().lastDay}
                    href={"/students/" + encodeURIComponent(entry().studentId)}
                  >
                    {entry().name}
                  </a>
                </h3>
                <p>{expiryText(entry())}</p>
              </li>
            )}
          </For>
        </ul>
        <Show when={props.more}>
          <p>There are more. They appear here once these are booked or over.</p>
        </Show>
      </Group>
    </Show>
  );
}

const GROUPS = ["lessons", "toMark", "unpaidTrials", "outstanding", "suspended"] as const;

function Orders(props: { orders: ReturnType<typeof createOrders> }) {
  return (
    <>
      <Show when={props.orders.waiting() > 0}>
        <section class="bc-portal-section" aria-labelledby="today-orders">
          <h2 id="today-orders">Orders</h2>
          <a id="students-orders" href="/orders" class="bc-text-button">
            {props.orders.waiting() === 1
              ? "1 order is waiting for payment"
              : props.orders.waiting() + " orders are waiting for payment"}
          </a>
        </section>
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
  const orders = createCached(["orders"], adminClient.orders);
  return {
    ...orders,
    waiting: () => orders.value()?.filter(({ state }) => state === "pending").length ?? 0,
  };
}

// What Ines has to do or know today.
export function Today() {
  const today = createCached(["today"], adminClient.today);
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
    !current.emailsUsedUp &&
    !current.zoomBroken &&
    GROUPS.every((group) => current[group].items.length === 0) &&
    current.attention.items.length === 0 &&
    current.expiring.items.length === 0 &&
    marked().size === 0;

  const [notice, setNotice] = createSignal<{ text: string }>();
  // The entry whose answer has just arrived, and whether a press has just been refused.
  let answered: string | undefined;
  let refused = false;
  // Before the first answer, nothing on the page can have changed.
  let loaded = false;
  // Every change of the page comes through here. If it takes the focused element away, the focus
  // stays in the row, goes on after an answered entry, or moves to a message that explains it.
  createEffect(
    () => {
      today.value();
      orders.value();
      marked();
      // Runs before the page changes.
      return { place: placeOf(answered), arrived: today.value() !== undefined };
    },
    ({ place, arrived }) => {
      const isFirst = !loaded;
      loaded = arrived;
      if (!place || (place.focused.isConnected && place.focused !== document.body)) return;
      const own = document.getElementById(place.row);
      if (isFirst) focusPage();
      else if (own) own.focus();
      else if (place.row !== "" && place.row === answered) {
        const next = place.others.map((id) => document.getElementById(id)).find(Boolean);
        if (next) next.focus();
        else focusPage();
      } else setNotice({ text: refused ? NOT_SAVED + CHANGED : CHANGED });
    },
  );
  const onAnswered = async (id: string, resolved: boolean) => {
    setNotice(undefined);
    answered = attentionId(id);
    const current = today.value();
    if (resolved && current) {
      const items = current.attention.items.filter((entry) => entry.id !== id);
      today.put({ ...current, attention: { ...current.attention, items } });
    } else await today.reload();
    flush();
    answered = undefined;
    if (resolved) await today.reload();
  };
  // The row explains itself as long as it is there.
  const onRefused = async (row: string, lessonId?: string) => {
    setNotice(undefined);
    refused = true;
    const arrived = await today.reload();
    // What was marked here before doesn't count any more.
    if (arrived && lessonId !== undefined && marked().has(lessonId))
      setMarked((before) => new Map([...before].filter(([id]) => id !== lessonId)));
    flush();
    refused = false;
    const isGone = arrived && document.getElementById(row) === null;
    if (isGone && notice() === undefined) setNotice({ text: NOT_SAVED + CHANGED });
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
          <Show keyed when={notice()}>
            {({ text }) => <LostRow text={text} />}
          </Show>
          <Show when={current().zoomBroken}>
            <Notice tone="problem">
              <p>
                Zoom has refused the access, so nobody can book. Under{" "}
                <a id="today-zoom-hours" href="/hours">
                  Hours
                </a>
                , link Zoom again or choose the shared link.
              </p>
            </Notice>
          </Show>
          <Show when={current().emailsUsedUp}>
            <Notice tone="waiting">
              <p>
                No more emails go out today. Waiting invitations are sent tomorrow. Password links
                that run out before then aren’t sent. To let someone in now, open them under{" "}
                <a id="today-emails-students" href="/students">
                  Students
                </a>
                , make a new link and copy it.
              </p>
            </Notice>
          </Show>
          <Show when={isEmpty(current()) && orders.status() === "ready" && orders.waiting() === 0}>
            <div class="bc-portal-card bc-today__empty">
              <BobaMascot mood="happy" size={120} />
              <p>You have no lessons today, and nothing is waiting for you. Enjoy your day!</p>
            </div>
          </Show>
          <div class="bc-columns">
            <div class="bc-column bc-column--wide">
              <Show when={current().attention.items.length > 0}>
                <Group id="today-attention" title="Needs your attention">
                  <AttentionList
                    entries={current().attention.items}
                    timezone={current().timezone}
                    onAnswered={(id, resolved) => void onAnswered(id, resolved)}
                    onRefused={(id) => void onRefused(attentionId(id))}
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
                  <Show when={webAddress(lesson().zoomUrl)}>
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
                      setNotice(undefined);
                      setMarked((before) => new Map(before).set(next.id, next));
                      void today.reload();
                    }}
                    onRefused={() => void onRefused("today-mark-" + lesson().id, lesson().id)}
                  />
                )}
              </LessonGroup>
            </div>
            <div class="bc-column">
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
              <ExpiringLessons items={current().expiring.items} more={current().expiring.more} />
              <Orders orders={orders} />
            </div>
          </div>
        </>
      )}
    </Show>
  );
}
