import type { Introduction, Visit, VisitTerms } from "@bubblychinese/contracts";
import {
  EMAIL_PATTERN,
  GOALS_LENGTH,
  VISITOR_NAME_LENGTH,
} from "@bubblychinese/contracts/constants";
import { METHOD_NAMES, PAYMENT_METHODS } from "@bubblychinese/contracts/offers";
import { createLeft, createPrivate } from "@bubblychinese/portal-ui";
import {
  buttonClasses,
  ChoiceField,
  createFormCheck,
  createProblem,
  createRetryKey,
  createTask,
  createTimeChoice,
  FormCheckField,
  goneText,
  momentText,
  Notice,
  readForm,
  SubmitButton,
  TextArea,
  TextField,
  TimePicker,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { createSignal, flush, Show, untrack } from "solid-js";
import { PAYMENT_NOTE, VISITS } from "../lib/visit-text";
import { visits } from "../lib/visits";
import { AskInes } from "./AskInes";

const HOUR_MS = 3_600_000;
const OPTIONS = PAYMENT_METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }));

interface FormProps {
  kind: Introduction;
  // Gets the part of the private link that opens the booking.
  onBooked: (token: string) => void;
}
interface Complaint {
  text: string;
  // What to do about it, before the way to Ines.
  or?: string;
  // Not booked by this request, but maybe by an earlier one whose answer was lost.
  refused?: boolean;
}
type FieldName = "name" | "email" | "method";
type Errors = Partial<Record<FieldName, string>>;
const FIRST: Record<FieldName, string> = {
  name: "visit-name",
  email: "visit-email",
  method: "visit-method-" + PAYMENT_METHODS[0],
};

// Whatever the reason, because the API doesn't tell it.
const REFUSED = {
  text: "This can’t be booked online.",
  or: "Choose another time",
  refused: true,
};

const deadline = (hours: number) =>
  hours === 0
    ? "until the start"
    : "until " + hours + (hours === 1 ? " hour" : " hours") + " before the start";

function Form(props: FormProps & { terms: VisitTerms }) {
  const kind = untrack(() => props.kind);
  const visit = VISITS[kind];
  const choice = createTimeChoice({
    load: visits.times(kind),
    minutes: visit.minutes,
    last: () => props.terms.lastStart,
  });
  const [problem, setProblem] = createProblem<Complaint>(choice);
  const [errors, setErrors] = createSignal<Errors>({});
  // The last request, while nobody knows what became of it. Until then nothing else can be sent, so
  // nobody books twice by accident.
  const [unsure, setUnsure] = createSignal<Visit>();
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();
  const waitFormCheck = createFormCheck();

  // What to send, or undefined if something is missing.
  const read = (field: ReturnType<typeof readForm>): Visit | undefined => {
    const [name, email, goals] = [
      field("name").trim(),
      field("email").trim(),
      field("goals").trim(),
    ];
    const method = PAYMENT_METHODS.find((entry) => entry === field("method"));
    const start = choice.start();
    const found: Errors = {
      ...(name === "" ? { name: "Enter your name." } : {}),
      ...(EMAIL_PATTERN.test(email)
        ? {}
        : { email: "Enter your email address, such as name@example.com." }),
      ...(kind === "trial" && !method ? { method: "Choose how you would like to pay." } : {}),
    };
    setErrors(found);
    if (start === undefined) setProblem({ text: "Choose a day and a time first." });
    const first = (["name", "email", "method"] as const).find((key) => found[key] !== undefined);
    if (first) document.getElementById(FIRST[first])?.focus();
    if (first || start === undefined) return undefined;
    const details = {
      name,
      email,
      goals: goals === "" ? null : goals,
      timezone: choice.timezone(),
      startsAt: start,
    };
    return kind === "trial" && method ? { kind, ...details, method } : { kind: "call", ...details };
  };

  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const details = unsure() ?? read(field);
      if (!details) return;
      const form = await waitFormCheck(field);
      if (!form || left()) return;
      const result = await visits.book(details, form, retry.keyFor(details));
      if (left()) return;
      if (result.ok && result.value.state !== "failed") {
        props.onBooked(result.value.token);
        return;
      }
      const failure = result.ok ? "Conflict" : result.failure;
      if (failure === "TemporaryFailure" || (failure === "Throttled" && unsure())) {
        setUnsure(details);
        flush();
        // Its field may have had the focus and is locked now.
        document.getElementById("visit-submit")?.focus();
        return;
      }
      setUnsure(undefined);
      retry.done();
      if (failure === "Throttled")
        setProblem({
          text: "That’s a lot of bookings or tries from your connection.",
          or: "Try again later",
        });
      else if (failure === "Validation")
        setProblem({
          text: "Check your name, email address and what you wrote.",
          or: "Try again",
        });
      else if ((await choice.reload()) !== "gone" && !left()) setProblem(REFUSED);
    });
  };

  const complaint = (): Complaint | undefined => {
    const gone = goneText(choice);
    return problem() ?? (gone === undefined ? undefined : { text: gone, refused: true });
  };
  const freeUntil = (start: number) => start - props.terms.cutoffHours * HOUR_MS;
  const Chosen = (chosen: { start: number }) => (
    <div class="bc-booking__chosen">
      <p>
        <strong>
          {whenText(chosen.start, chosen.start + visit.minutes * 60_000, choice.timezone())}
        </strong>
      </p>
      <p>
        {timezoneText(choice.timezone())}, {visit.minutes} minutes with Ines on Zoom
      </p>
      <p>{visit.price}</p>
      <p>
        {freeUntil(chosen.start) > Date.now()
          ? "Moving or cancelling is free until " +
            momentText(freeUntil(chosen.start), choice.timezone()) +
            "."
          : "This time is too soon to move or cancel it for free. If you cancel, " +
            visit.late +
            "."}
      </p>
    </div>
  );
  return (
    <form method="post" novalidate onSubmit={submit} class="bc-checkout" aria-label={visit.book}>
      <FormCheckField />
      <fieldset class="bc-checkout__main" disabled={unsure() !== undefined}>
        <TimePicker id="visit" choice={choice} />
        <div class="bc-field-row">
          <TextField
            id="visit-name"
            name="name"
            label="Your name"
            autocomplete="name"
            maxlength={VISITOR_NAME_LENGTH}
            error={errors().name}
          />
          <TextField
            id="visit-email"
            name="email"
            label="Email"
            type="email"
            autocomplete="email"
            maxlength={254}
            hint="Google sends the invitation with the Zoom link here."
            error={errors().email}
          />
        </div>
        <TextArea
          id="visit-goals"
          name="goals"
          label="What would you like to learn? (optional)"
          maxlength={GOALS_LENGTH}
        />
        <Show when={kind === "trial"}>
          <ChoiceField
            id="visit-method"
            name="method"
            legend="How would you like to pay?"
            options={OPTIONS}
            error={errors().method}
          />
        </Show>
      </fieldset>
      <div class="bc-checkout__side">
        <h2>Your booking</h2>
        <Show
          when={choice.start()}
          fallback={<p class="bc-field__hint">Choose a day and a time.</p>}
        >
          {(start) => <Chosen start={start()} />}
        </Show>
        <p>
          <Show when={kind === "trial"}>{PAYMENT_NOTE} </Show>
          You can move or cancel for free {deadline(props.terms.cutoffHours)}. If you cancel later,{" "}
          {visit.late}.
        </p>
        <Show
          when={unsure()}
          fallback={
            <Show when={complaint()}>
              {(message) => (
                <Notice tone="problem">
                  <p>
                    {message().text}
                    <Show when={message().or}>
                      {(advice) => (
                        <>
                          {" "}
                          {advice()}, or{" "}
                          <AskInes id="visit-ask" text="write to Ines on Instagram" />.
                        </>
                      )}
                    </Show>
                  </p>
                  <Show when={message().refused}>
                    <p>If you booked before, look for Google’s invitation in your email.</p>
                  </Show>
                </Notice>
              )}
            </Show>
          }
        >
          {(sent) => (
            <Notice tone="problem">
              <p>
                We didn’t get an answer, so we can’t tell whether your {visit.name} on{" "}
                {momentText(sent().startsAt, sent().timezone)} is booked. Try again. It can’t be
                booked twice.
              </p>
              <p>
                If it keeps failing, look for an invitation from Google in your email, or{" "}
                <AskInes id="visit-ask" text="ask Ines on Instagram" />.
              </p>
            </Notice>
          )}
        </Show>
        <SubmitButton id="visit-submit" busy={busy() && "Booking…"}>
          {unsure() ? "Try again" : "Book " + visit.title.toLowerCase()}
        </SubmitButton>
        <p class="bc-field__hint">
          By booking, you agree that we store these details as described in the{" "}
          <a id="visit-privacy-link" href="/privacy" class="bc-inline-link">
            privacy policy
          </a>
          .
        </p>
      </div>
    </form>
  );
}

// Only for the browser, because it starts with the timezone of the device.
export function BookingForm(props: FormProps) {
  const terms = createPrivate(visits.terms);
  const retry = () => {
    document.getElementById("main-content")?.focus();
    void terms.refresh();
  };
  return (
    <Show
      when={terms.value()}
      fallback={
        <Show when={terms.status() === "failed"} fallback={<output>Loading free times…</output>}>
          <Notice tone="waiting">
            <p>
              We can’t show free times right now. Try again in a little while, or{" "}
              <AskInes id="visit-ask" text="write to Ines on Instagram" />.
            </p>
            <button
              id="visit-retry"
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm" })}
              onClick={retry}
            >
              Try again
            </button>
          </Notice>
        </Show>
      }
    >
      {(current) => <Form kind={props.kind} terms={current()} onBooked={props.onBooked} />}
    </Show>
  );
}
