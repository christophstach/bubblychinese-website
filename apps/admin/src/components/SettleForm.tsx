import type { AdminLesson, LessonPackage, Settlement } from "@bubblychinese/contracts";
import { METHOD_NAMES, PAYMENT_METHODS, TRIAL_CENTS } from "@bubblychinese/contracts/offers";
import {
  ChoiceField,
  createLeft,
  createPrivate,
  failureMessage,
  leaveIfEnded,
  Notice,
  readForm,
  SubmitButton,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { buttonClasses, dayAt, dayText } from "@bubblychinese/ui";
import { createSignal, flush, Match, onSettled, Show, Switch, untrack } from "solid-js";
import { adminClient } from "../client";
import { CloseButton, FormTitle, lostText, type ChangeFormProps } from "./ChangeForms";
import { ReasonField, reasonProblem } from "./confirmation";
import { dollars, readAmount } from "./money";
import { ReceiptFields } from "./ReceiptFields";

const [PAYMENT, WAIVER] = ["payment", "waiver"];

const covers = ({ startsOn, lastDay, available }: LessonPackage, day: string) =>
  available > 0 && startsOn <= day && day <= lastDay;
const lessonsLeft = (count: number) => count + (count === 1 ? " lesson left" : " lessons left");

interface Asked {
  settlement: Settlement;
  // What will be written down, in words.
  summary: string;
  confirm: string;
}

interface SettleFormProps extends ChangeFormProps {
  onSettled: (lesson: AdminLesson) => void;
}

// How a lesson that is still open gets paid. Ines confirms it once, because a package can’t be taken back here.
export function SettleForm(props: SettleFormProps) {
  const { id, kind, studentId, startsAt, paymentMethod } = untrack(() => props.lesson);
  const timezone = untrack(() => props.timezone);
  const day = dayAt(startsAt, timezone);
  const today = dayAt(Date.now(), timezone);
  // A trial can't come from a package.
  const packages = createPrivate<readonly LessonPackage[]>((signal) =>
    studentId === null || kind !== "lesson"
      ? Promise.resolve({ ok: true, value: [] })
      : adminClient.packages(studentId, signal),
  );
  const suitable = () => (packages.value() ?? []).filter((entry) => covers(entry, day));
  const [way, setWay] = createSignal("");
  const [asked, setAsked] = createSignal<Asked>();
  const [problem, setProblem] = createSignal<string>();
  const [reasonError, setReasonError] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();

  // What the form says, or undefined after telling what is missing.
  const read = (field: (name: string) => string): Asked | undefined => {
    if (way() === PAYMENT) {
      const amountCents = readAmount(field("amount"));
      if (amountCents === null) {
        setProblem("Enter the amount like 40 or 40.50.");
        return undefined;
      }
      const currency = field("currency").trim().toUpperCase();
      if (!/^[A-Z]{3}$/u.test(currency)) {
        setProblem("Enter the currency as three letters, such as USD.");
        return undefined;
      }
      const method = PAYMENT_METHODS.find((entry) => entry === field("method"));
      if (method === undefined) {
        setProblem("Choose how it was paid.");
        return undefined;
      }
      const receivedOn = field("receivedOn");
      // A year can have more than four digits in a date field.
      if (!/^\d{4}-/u.test(receivedOn) || receivedOn > today) {
        setProblem("Enter the day on which the money arrived. It can’t be in the future.");
        return undefined;
      }
      const amount =
        currency === "USD" ? dollars(amountCents) : (amountCents / 100).toFixed(2) + " " + currency;
      return {
        settlement: { kind: "payment", amountCents, currency, method, receivedOn },
        summary:
          amount + " with " + METHOD_NAMES[method] + ", received on " + dayText(receivedOn) + ".",
        confirm: "Record payment",
      };
    }
    if (way() === WAIVER) {
      const reason = field("reason").trim();
      const missing = reasonProblem(reason);
      if (missing !== undefined) {
        setReasonError(missing);
        return undefined;
      }
      return {
        settlement: { kind: "waiver", reason },
        summary: "Nothing has to be paid for this lesson. Your reason: " + reason,
        confirm: "Waive the payment",
      };
    }
    const chosen = suitable().find((entry) => entry.id === way());
    if (!chosen) {
      setProblem("Choose how it is settled.");
      return undefined;
    }
    return {
      settlement: { kind: "package", packageId: chosen.id },
      summary:
        "One lesson from the package valid until " +
        dayText(chosen.lastDay) +
        ". Now it has " +
        lessonsLeft(chosen.available) +
        ".",
      confirm: "Use this package",
    };
  };
  const goOn = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    if (busy()) return;
    setProblem(undefined);
    setReasonError(undefined);
    setAsked(read(field));
  };
  const goBack = () => {
    setProblem(undefined);
    setAsked(undefined);
    flush();
    document.getElementById("settle-submit")?.focus();
  };
  const send = ({ settlement }: Asked) =>
    run(async () => {
      setProblem(undefined);
      const key = props.retry.keyFor({ settle: id, settlement });
      const result = await adminClient.settleLesson(id, settlement, key);
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onSettled(result.value);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        setProblem(lostText(failure));
        return;
      }
      if (!(await props.recheck()) || left()) return;
      await packages.reload();
      if (left()) return;
      goBack();
      setProblem(
        failure === "Validation"
          ? failureMessage(failure)
          : "That didn’t work. The package may have changed in the meantime. Check your choice and try again.",
      );
    });

  const Question = (question: { asked: Asked }) => {
    let box: HTMLFieldSetElement | undefined;
    onSettled(() => {
      box?.focus();
    });
    return (
      <fieldset
        tabindex={-1}
        class="bc-confirm"
        ref={(element) => {
          box = element;
        }}
      >
        <legend class="bc-confirm__title">Is this right?</legend>
        <p>{question.asked.summary}</p>
        <p>
          {question.asked.settlement.kind === "package"
            ? "This can’t be undone."
            : "If you notice a mistake later, you can correct it on this page."}
        </p>
        <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
        <div class="bc-portal-actions">
          <button
            id="settle-back"
            type="button"
            class={buttonClasses({ variant: "secondary", size: "md" })}
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => {
              if (!busy()) goBack();
            }}
          >
            Go back
          </button>
          <button
            id="settle-confirm"
            type="button"
            class={buttonClasses({ size: "md" })}
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => void send(question.asked)}
          >
            {busy() ? "Saving…" : question.asked.confirm}
          </button>
        </div>
      </fieldset>
    );
  };
  const options = () => [
    ...suitable().map((entry) => ({
      value: entry.id,
      label: "Use a lesson from the package valid until " + dayText(entry.lastDay),
      detail:
        lessonsLeft(entry.available) + (entry.reference === null ? "" : ", " + entry.reference),
    })),
    { value: PAYMENT, label: "Payment received", detail: "For this lesson only" },
    { value: WAIVER, label: "Nothing to pay", detail: "For example as a gift" },
  ];
  return (
    <section class="bc-booking bc-inset" aria-labelledby="settle-title">
      <FormTitle id="settle-title">How is this settled?</FormTitle>
      <Show
        when={packages.value()}
        fallback={<Unavailable status={packages.status()} retry={packages.refresh} />}
      >
        {/* Hidden instead of gone, so that everything is still there after going back. */}
        <div hidden={asked() !== undefined}>
          <form
            method="post"
            novalidate
            onSubmit={goOn}
            class="bc-booking"
            aria-labelledby="settle-title"
          >
            <Show when={kind === "lesson" && suitable().length === 0}>
              <p>No package of the student covers {dayText(day)} and has a lesson left.</p>
            </Show>
            <ChoiceField
              name="way"
              legend="Settle it with"
              value={way()}
              options={options()}
              onChoose={(value) => {
                setWay(value);
                setProblem(undefined);
              }}
            />
            <Switch>
              <Match when={way() === PAYMENT}>
                <ReceiptFields
                  amountCents={kind === "trial" ? TRIAL_CENTS : null}
                  method={paymentMethod}
                  day={today}
                />
              </Match>
              <Match when={way() === WAIVER}>
                <ReasonField error={reasonError()} />
              </Match>
            </Switch>
            <Show when={asked() === undefined && problem()}>
              {(message) => <Notice tone="problem">{message()}</Notice>}
            </Show>
            <SubmitButton id="settle-submit" busy={false}>
              Continue
            </SubmitButton>
          </form>
        </div>
        <Show keyed when={asked()}>
          {(current) => <Question asked={current} />}
        </Show>
      </Show>
      <CloseButton id="settle-close" busy={busy()} close={props.onClose}>
        Settle it later
      </CloseButton>
    </section>
  );
}
