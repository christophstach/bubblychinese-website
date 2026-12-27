import type { GuestBooking } from "@bubblychinese/contracts";
import {
  ChangeNotice,
  FocusNotice,
  LessonsPaused,
  type Change,
  type Outcome,
  type Told,
} from "@bubblychinese/ui/portal";
import { createLeft, createPrivate, createWatch, failureMessage } from "@bubblychinese/portal";
import {
  buttonClasses,
  createProblem,
  createRetryKey,
  createTask,
  createTimeChoice,
  goneText,
  LinkBox,
  momentText,
  Notice,
  SubmitButton,
  TimePicker,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import {
  createEffect,
  createSignal,
  flush,
  Match,
  onSettled,
  Show,
  Switch,
  untrack,
} from "solid-js";
import { PAYMENT_NOTE, VISITS } from "../lib/visit-text";
import { visits } from "../lib/visits";
import { AskInes } from "./AskInes";

type VisitChange = Change<GuestBooking>;

const spanText = ({ startsAt, endsAt, timezone }: GuestBooking) =>
  whenText(startsAt, endsAt, timezone);
const isAhead = ({ state, changing, startsAt }: GuestBooking) =>
  state === "booked" && changing === null && startsAt > Date.now();

function movedText({ change, lesson, timezone, paused }: Told<GuestBooking>, outcome: Outcome) {
  if (change.kind !== "move") return "";
  const when =
    whenText(change.to, change.to + lesson.endsAt - lesson.startsAt, timezone) +
    ", " +
    timezoneText(timezone);
  if (outcome === "refused")
    return (
      "We couldn’t move it to " +
      when +
      ". It stays on " +
      momentText(change.lesson.startsAt, change.lesson.timezone) +
      "."
    );
  return outcome === "waiting"
    ? "Your new time is being confirmed: " +
        when +
        ". Until then, you see the old one below." +
        (paused ? "" : " This page updates by itself.")
    : "Moved to " + when + ". Google sends you an updated invitation.";
}

interface FormProps {
  token: string;
  booking: GuestBooking;
  // Lives as long as the booking is shown, so a request can be repeated after closing the form.
  retry: ReturnType<typeof createRetryKey>;
  // While a request runs, no form closes and no other one opens.
  task: ReturnType<typeof createTask>;
  // Reads the booking again after a refusal. If it can't be changed in this way any more, the page
  // closes the form and explains, and this answers false.
  recheck: () => Promise<boolean>;
  onClose: () => void;
}

function MoveForm(
  props: FormProps & {
    last: () => number | undefined;
    onMoved: (booking: GuestBooking, to: number, timezone: string) => void;
  },
) {
  // The form belongs to the booking as it was when it opened.
  const { kind, startsAt, endsAt, timezone } = untrack(() => props.booking);
  const token = untrack(() => props.token);
  const { name } = VISITS[kind];
  const choice = createTimeChoice({
    load: visits.moveTimes(token),
    minutes: (endsAt - startsAt) / 60_000,
    near: startsAt,
    hidden: startsAt,
    timezone,
    last: () => props.last(),
  });
  const [problem, setProblem] = createProblem(choice);
  // Too many moves, in ten minutes or in a day.
  const [stopped, setStopped] = createSignal(false);
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();
  let heading: HTMLHeadingElement | undefined;
  onSettled(() => {
    heading?.focus();
  });
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      setProblem(undefined);
      setStopped(false);
      const start = choice.start();
      if (start === undefined) {
        setProblem("Choose a day and a time first.");
        return;
      }
      const result = await visits.move(token, start, props.retry.keyFor({ move: start }));
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onMoved(result.value, start, choice.timezone());
        return;
      }
      const { failure } = result;
      if (failure === "Throttled") {
        setStopped(true);
        return;
      }
      if (failure === "TemporaryFailure") {
        setProblem(
          `We didn’t get an answer, so we can’t tell whether your ${name} has moved. Press Move ${name} again. It can’t be moved twice.`,
        );
        return;
      }
      if (!(await props.recheck()) || left()) return;
      if ((await choice.reload()) !== "gone" && !left())
        setProblem(`We couldn’t move your ${name} to that time. Choose another one.`);
    });
  };
  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="move-title"
    >
      <h2
        id="move-title"
        tabindex={-1}
        ref={(element) => {
          heading = element;
        }}
      >
        Choose a new time
      </h2>
      <div class="bc-move">
        <div class="bc-move__main">
          <TimePicker id="move" choice={choice} />
        </div>
        <div class="bc-move__side">
          <Show
            when={choice.start()}
            fallback={<p class="bc-field__hint">Choose a day and a time.</p>}
          >
            {(start) => (
              <div class="bc-booking__chosen">
                <p>
                  <strong>
                    {whenText(start(), start() + endsAt - startsAt, choice.timezone())}
                  </strong>
                </p>
                <p>{timezoneText(choice.timezone())}</p>
              </div>
            )}
          </Show>
          <Show when={problem() ?? goneText(choice)}>
            {(message) => <Notice tone="problem">{message()}</Notice>}
          </Show>
          <Show when={stopped()}>
            <Notice tone="problem">
              Your {name} can’t be moved again for now. Try again later, or{" "}
              <AskInes id="move-ask" text="write to Ines on Instagram" />.
            </Notice>
          </Show>
          <SubmitButton id="move-submit" busy={busy() && "Moving…"}>
            Move {name}
          </SubmitButton>
          <button
            id="move-close"
            type="button"
            class="bc-text-button"
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => {
              props.onClose();
            }}
          >
            Keep this time
          </button>
        </div>
      </div>
    </form>
  );
}

function CancelForm(props: FormProps & { onCancelled: (booking: GuestBooking) => void }) {
  const { kind, freeUntil, timezone } = untrack(() => props.booking);
  const token = untrack(() => props.token);
  const visit = VISITS[kind];
  // Changes only through an answer, never while someone is about to press the button.
  const [late, setLate] = createSignal(Date.now() > freeUntil);
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();
  let heading: HTMLHeadingElement | undefined;
  const focus = () => {
    heading?.focus();
  };
  onSettled(focus);
  const cancel = (acceptLate: boolean) =>
    run(async () => {
      setProblem(undefined);
      const result = await visits.cancel(token, acceptLate, props.retry.keyFor({ acceptLate }));
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onCancelled(result.value);
        return;
      }
      const { failure } = result;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        setProblem(
          failureMessage(failure, {
            TemporaryFailure: `We didn’t get an answer, so we can’t tell whether your ${visit.name} is cancelled. Please press the button again.`,
          }),
        );
        return;
      }
      if (!(await props.recheck()) || left()) return;
      if (acceptLate) setProblem(`We couldn’t cancel your ${visit.name}. Please try again.`);
      else {
        // This device's clock may differ from the one that decides.
        setLate(true);
        onSettled(focus);
      }
    });
  const Confirm = (button: { late: boolean; label: string }) => (
    <button
      id="cancel-submit"
      type="button"
      class={buttonClasses()}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => void cancel(button.late)}
    >
      {busy() ? "Cancelling…" : button.label}
    </button>
  );
  const Keep = () => (
    <button
      id="cancel-close"
      type="button"
      class={buttonClasses({ variant: "secondary" })}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => {
        props.onClose();
      }}
    >
      Keep {visit.name}
    </button>
  );
  return (
    <section class="bc-booking bc-inset" aria-labelledby="cancel-title">
      <h2
        id="cancel-title"
        tabindex={-1}
        ref={(element) => {
          heading = element;
        }}
      >
        {late() ? "Cancel late?" : `Cancel this ${visit.name}?`}
      </h2>
      <Show
        when={late()}
        fallback={<p>Cancelling is free until {momentText(freeUntil, timezone)}.</p>}
      >
        <p>
          Cancelling was free until {momentText(freeUntil, timezone)}. If you cancel now,{" "}
          {visit.late}.
        </p>
      </Show>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <div class="bc-visit__actions">
        {/* The other order, so that a second press in the same place can't cancel late. */}
        <Show
          when={late()}
          fallback={
            <>
              <Confirm late={false} label={"Cancel " + visit.name} />
              <Keep />
            </>
          }
        >
          <Keep />
          <Confirm late label="Cancel anyway" />
        </Show>
      </div>
    </section>
  );
}

function Cancelled(props: { booking: GuestBooking }) {
  const visit = () => VISITS[props.booking.kind];
  const result = () => {
    if (props.booking.payment === "paid")
      return "You have paid already, so Ines will get in touch with you about that.";
    return props.booking.usedUp
      ? "It was cancelled late, so " + visit().late + "."
      : "You can book another one at any time.";
  };
  return (
    <div class="bc-booking">
      <FocusNotice tone="success">
        Your {visit().name} on {momentText(props.booking.startsAt, props.booking.timezone)} is
        cancelled. {result()}
      </FocusNotice>
      <Show when={!props.booking.usedUp}>
        <div class="bc-visit__actions">
          <a
            id="booking-again"
            href={"/book/" + props.booking.kind}
            class={buttonClasses({ variant: "secondary" })}
          >
            Book another time
          </a>
        </div>
      </Show>
    </div>
  );
}

// Takes the focus only if it replaces a booking that was shown before.
function Unknown(props: { replaces?: boolean }) {
  const text = (
    <>
      <p>
        This link doesn’t open a booking. It may be incomplete, or the booking is over or cancelled.
      </p>
      <p>
        Open the link in your invitation again, or{" "}
        <AskInes id="booking-ask" text="write to Ines on Instagram" />.
      </p>
    </>
  );
  return untrack(() => props.replaces) ? (
    <FocusNotice tone="waiting">{text}</FocusNotice>
  ) : (
    <Notice tone="waiting">{text}</Notice>
  );
}

function StateNotice(props: { booking: GuestBooking; paused: boolean }) {
  const when = () => spanText(props.booking) + ", " + timezoneText(props.booking.timezone);
  return (
    <Switch>
      <Match when={props.booking.state === "holding"}>
        <Notice tone="waiting">
          Being confirmed: {when()}. This time is held for you.
          {props.paused ? "" : " This page updates by itself."}
        </Notice>
      </Match>
      <Match when={props.booking.state === "failed"}>
        <Notice tone="problem">
          <p>
            Your {VISITS[props.booking.kind].name} on {when()} couldn’t be confirmed. It isn’t
            booked.
          </p>
          <a id="booking-again" href={"/book/" + props.booking.kind} class="bc-text-button">
            Choose another time
          </a>
        </Notice>
      </Match>
      <Match when={props.booking.state === "booked"}>
        <Notice tone="success">Booked: {when()}.</Notice>
      </Match>
    </Switch>
  );
}

function Facts(props: { booking: GuestBooking }) {
  const visit = () => VISITS[props.booking.kind];
  return (
    <>
      <dl class="bc-buy__terms">
        <div>
          <dt>Booking</dt>
          <dd>{visit().title}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{visit().minutes} minutes on Zoom</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>
            {visit().price}
            {props.booking.payment === "paid" ? ", Paid" : ""}
          </dd>
        </div>
      </dl>
      <Show when={props.booking.payment === "open"}>
        <p>{PAYMENT_NOTE}</p>
      </Show>
    </>
  );
}

type Open = "move" | "cancel";

function Booking(props: { token: string }) {
  const token = untrack(() => props.token);
  const source = createPrivate((signal) => visits.booking(token, signal));
  // Only limits how far ahead a booking can be moved. Without it, the picker has no end.
  const terms = createPrivate(visits.terms);
  const [ended, setEnded] = createSignal<GuestBooking>();
  const booking = () => source.value();
  let wasShown = false;
  createEffect(booking, (current) => {
    if (current) wasShown = true;
  });
  const settling = () => {
    const current = booking();
    return current && !ended() ? [{ ...current, id: "booking" }] : [];
  };
  const watch = createWatch(source, settling);
  const retry = createRetryKey();
  const task = createTask();
  const [open, setOpen] = createSignal<Open>();
  const [moved, setMoved] = createSignal<{ change: VisitChange; timezone: string }>();
  // Changes only with an answer or a press.
  const [now, setNow] = createSignal(() => {
    booking();
    return Date.now();
  });

  const start = (form: Open, { freeUntil }: GuestBooking) => {
    if (task.busy()) return;
    const time = Date.now();
    setNow(time);
    setMoved(undefined);
    if (form === "move" && time > freeUntil) {
      flush();
      document.getElementById("booking-late")?.focus();
    } else setOpen(form);
  };
  const close = (form: Open) => {
    if (task.busy()) return;
    setOpen(undefined);
    flush();
    document.getElementById("booking-" + form)?.focus();
  };
  const recheck = async (form: Open) => {
    await source.reload();
    flush();
    const current = booking();
    // The page says by itself that the link has ended.
    if (!current) return false;
    const late = Date.now() > current.freeUntil;
    if (isAhead(current) && !(form === "move" && late)) return true;
    setOpen(undefined);
    setNow(Date.now());
    flush();
    document.getElementById(isAhead(current) ? "booking-late" : "main-content")?.focus();
    return false;
  };
  const again = () => {
    document.getElementById("main-content")?.focus();
    void source.refresh();
  };

  const Actions = (row: { booking: GuestBooking }) => {
    const late = () => now() > row.booking.freeUntil;
    const Action = (button: { form: Open; label: string }) => (
      <button
        id={"booking-" + button.form}
        type="button"
        class={buttonClasses({ variant: "secondary" })}
        aria-disabled={task.busy() ? "true" : undefined}
        onClick={() => {
          start(button.form, row.booking);
        }}
      >
        {button.label}
      </button>
    );
    return (
      <Show when={isAhead(row.booking) && row.booking.startsAt > now()}>
        <Show
          when={late()}
          fallback={
            <p>
              Moving or cancelling is free until{" "}
              {momentText(row.booking.freeUntil, row.booking.timezone)}.
            </p>
          }
        >
          <p id="booking-late" tabindex={-1}>
            Moving it yourself was possible until{" "}
            {momentText(row.booking.freeUntil, row.booking.timezone)}. If you need another time,{" "}
            <AskInes id="booking-ask" text="write to Ines on Instagram" />.
          </p>
        </Show>
        <div class="bc-visit__actions">
          <Show when={!late()}>
            <Action form="move" label="Move" />
          </Show>
          <Action form="cancel" label="Cancel" />
        </div>
      </Show>
    );
  };

  const isMoving = () => booking()?.changing === "move" && moved() !== undefined;
  const Details = (row: { booking: GuestBooking }) => (
    <div class="bc-checkout">
      <div class="bc-checkout__main">
        <Show
          keyed
          when={moved()}
          fallback={<StateNotice booking={row.booking} paused={watch.paused()} />}
        >
          {(entry) => (
            <ChangeNotice
              text={movedText}
              change={entry.change}
              lesson={row.booking}
              timezone={entry.timezone}
              paused={watch.paused()}
            />
          )}
        </Show>
        <LessonsPaused lessons={watch} />
        <Show when={row.booking.state !== "failed"}>
          {/* The notice names only the new time, which isn't certain yet. */}
          <Show when={isMoving()}>
            <p>
              <strong>{spanText(row.booking)}</strong>, {timezoneText(row.booking.timezone)}
            </p>
          </Show>
          <Facts booking={row.booking} />
          <Switch fallback={<Actions booking={row.booking} />}>
            <Match when={open() === "move"}>
              <MoveForm
                token={token}
                booking={row.booking}
                retry={retry}
                task={task}
                last={() => terms.value()?.lastStart}
                recheck={() => recheck("move")}
                onClose={() => {
                  close("move");
                }}
                onMoved={(lesson, to, timezone) => {
                  source.put(lesson);
                  setOpen(undefined);
                  setMoved({ change: { kind: "move", lesson, to }, timezone });
                }}
              />
            </Match>
            <Match when={open() === "cancel"}>
              <CancelForm
                token={token}
                booking={row.booking}
                retry={retry}
                task={task}
                recheck={() => recheck("cancel")}
                onClose={() => {
                  close("cancel");
                }}
                onCancelled={(lesson) => {
                  setEnded(lesson);
                }}
              />
            </Match>
          </Switch>
        </Show>
      </div>
      <Show when={row.booking.state !== "failed"}>
        <div class="bc-checkout__side bc-checkout__side--plain">
          <LinkBox
            id="booking-link"
            label="Your private link"
            link={window.location.origin + "/booking#" + token}
            copied="Copied."
          >
            Google sends you an invitation by email with the Zoom link. This link is also in it.
            Keep it to yourself, because anyone who has it can move or cancel your booking.
          </LinkBox>
        </div>
      </Show>
    </div>
  );

  return (
    <Switch fallback={<output>Loading your booking…</output>}>
      <Match when={ended()}>{(entry) => <Cancelled booking={entry()} />}</Match>
      <Match when={booking()}>{(current) => <Details booking={current()} />}</Match>
      <Match when={booking() === null}>
        <Unknown replaces={wasShown} />
      </Match>
      <Match when={source.status() === "failed"}>
        <Notice tone="waiting">
          <p>
            We can’t show your booking right now. Try again in a little while, or{" "}
            <AskInes id="booking-ask" text="write to Ines on Instagram" />.
          </p>
          <button
            id="booking-retry"
            type="button"
            class={buttonClasses({ variant: "secondary", size: "sm" })}
            onClick={again}
          >
            Try again
          </button>
        </Notice>
      </Match>
    </Switch>
  );
}

const hashNow = () => window.location.hash.slice(1);
// Links inside the page have an ID after #. Every private link has a dot.
const isAnchor = (hash: string) => hash !== "" && !hash.includes(".");

// Only for the browser, because the part after # never reaches a server. It stays in the address,
// so a reload or a bookmark opens the booking again.
export function ManageBooking() {
  const first = hashNow();
  const [token, setToken] = createSignal(isAnchor(first) ? "" : first);
  let shown = untrack(token);
  const look = () => {
    const hash = hashNow();
    if (isAnchor(hash)) {
      // The skip link was used. The address gets its booking back.
      const { pathname } = window.location;
      window.history.replaceState(
        window.history.state,
        "",
        pathname + (shown === "" ? "" : "#" + shown),
      );
      return;
    }
    shown = hash;
    setToken(hash);
  };
  onSettled(() => {
    window.addEventListener("hashchange", look);
    return () => {
      window.removeEventListener("hashchange", look);
    };
  });
  return (
    <Show keyed when={token()} fallback={<Unknown />}>
      {(current) => <Booking token={current} />}
    </Show>
  );
}
