import type { Introduction, IntroductionUse } from "@bubblychinese/contracts";
import { EMAIL_PATTERN } from "@bubblychinese/contracts/constants";
import { createLeft, createPrivate, failureMessage, leaveIfEnded } from "@bubblychinese/portal";
import {
  buttonClasses,
  createRetryKey,
  createTask,
  Notice,
  readForm,
  TextField,
} from "@bubblychinese/ui";
import { FocusNotice, Unavailable } from "@bubblychinese/ui/portal";
import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { adminClient } from "../client";

const KINDS: { kind: Introduction; name: string }[] = [
  { kind: "call", name: "Free call" },
  { kind: "trial", name: "Trial lesson" },
];
const TEXTS: Record<IntroductionUse["state"], string> = {
  free: "Not used yet",
  booked: "Booked. Cancel it to allow another one.",
  used: "Used",
};
const CHANGED = "This changed in the meantime. Below you see how it stands now.";

interface IntroductionsProps {
  email: string;
  // What is known is read again when this changes, such as the state of a lesson beside it.
  version?: string;
  // The lesson whose page this is on, which needs no link to itself.
  lessonId?: string;
  // The student whose page this is on, who needs no hint about their own address.
  studentId?: string;
}
// Whether an address can still book a free call and a trial lesson on the website.
function Introductions(props: IntroductionsProps) {
  const email = untrack(() => props.email);
  const uses = createPrivate((signal) => adminClient.introductions(email, signal));
  const [problem, setProblem] = createSignal<string>();
  const [changed, setChanged] = createSignal(false);
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();
  createEffect(
    () => props.version,
    () => {
      void uses.reload();
    },
    { defer: true },
  );
  const set = (kind: Introduction, used: boolean) =>
    run(async () => {
      setProblem(undefined);
      setChanged(false);
      const change = { email, kind, used };
      const result = await adminClient.setIntroduction(change, retry.keyFor(change));
      if (left()) return;
      if (result.ok) {
        retry.done();
        uses.put(result.value);
        return;
      }
      if (leaveIfEnded(result.failure)) return;
      if (result.failure === "Conflict") {
        retry.done();
        if ((await uses.reload()) && !left()) setChanged(true);
      } else setProblem(failureMessage(result.failure));
    });
  return (
    <Show
      when={uses.value()}
      fallback={<Unavailable status={uses.status()} retry={uses.refresh} />}
    >
      {(current) => (
        <div class="bc-introductions">
          <Show when={changed()}>
            <FocusNotice tone="problem">{CHANGED}</FocusNotice>
          </Show>
          <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
          <For each={current().matches.filter(({ id }) => id !== props.studentId)}>
            {(student) => (
              <Notice tone="waiting">
                <p>
                  Your student{" "}
                  <a
                    id={"introduction-student-" + student.id}
                    href={"/students/" + encodeURIComponent(student.id)}
                  >
                    {student.name}
                  </a>{" "}
                  uses this email address. Bookings on the website aren’t added to their account.
                </p>
              </Notice>
            )}
          </For>
          <For each={KINDS}>
            {({ kind, name }) => {
              const use = () => current()[kind];
              return (
                <fieldset class="bc-introductions__kind">
                  <legend class="bc-field__label">{name}</legend>
                  <output>{TEXTS[use().state]}</output>
                  <div class="bc-portal-actions">
                    <Show when={use().state !== "booked"}>
                      <button
                        id={"introduction-" + kind}
                        type="button"
                        aria-disabled={busy() ? "true" : undefined}
                        class={buttonClasses({ variant: "secondary", size: "sm" })}
                        onClick={() => void set(kind, use().state === "free")}
                      >
                        {use().state === "free"
                          ? `Mark the ${name.toLowerCase()} as used`
                          : `Allow another ${name.toLowerCase()}`}
                      </button>
                    </Show>
                    <Show when={use().lesson?.id !== props.lessonId && use().lesson}>
                      {(lesson) => (
                        <a
                          id={"introduction-" + kind + "-lesson"}
                          href={"/lessons/" + encodeURIComponent(lesson().id)}
                          class="bc-text-button"
                        >
                          See the {name.toLowerCase()}
                        </a>
                      )}
                    </Show>
                  </div>
                </fieldset>
              );
            }}
          </For>
        </div>
      )}
    </Show>
  );
}

// For the page about one person.
export function IntroductionPanel(props: IntroductionsProps) {
  return (
    <section class="bc-portal-section" aria-labelledby="introductions">
      <h2 id="introductions">Free call and trial lesson</h2>
      <p>Each email address can book one of each on the website.</p>
      <Introductions {...props} />
    </section>
  );
}

// For any address, also of someone who has never been in this portal.
export function IntroductionLookUp() {
  // A new object with every press, so the same address is looked up again.
  const [found, setFound] = createSignal<{ email: string }>();
  const [error, setError] = createSignal<string>();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const entered = readForm(event)("email").trim();
    const isComplete = EMAIL_PATTERN.test(entered);
    setError(isComplete ? undefined : "Enter a complete email address.");
    if (isComplete) setFound({ email: entered });
    else document.getElementById("introductions-email")?.focus();
  };
  return (
    <section class="bc-portal-section" aria-labelledby="introductions">
      <h2 id="introductions">Free calls and trial lessons</h2>
      <p>
        Each email address can book one of each on the website. Look up an address to allow another
        one, or to mark them as used for someone who came before.
      </p>
      <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
        <TextField
          id="introductions-email"
          name="email"
          label="Email"
          type="email"
          autocomplete="off"
          error={error()}
        />
        <button
          id="introductions-look-up"
          type="submit"
          class={buttonClasses({ variant: "secondary", size: "md" })}
        >
          Look up
        </button>
      </form>
      <Show keyed when={found()}>
        {({ email }) => (
          <>
            <p class="bc-introductions__email">
              <strong>{email}</strong>
            </p>
            <Introductions email={email} />
          </>
        )}
      </Show>
    </section>
  );
}
