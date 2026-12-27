import type { FailureTag, LessonPackage } from "@bubblychinese/contracts";
import { createCached, failureMessage } from "@bubblychinese/portal";
import {
  buttonClasses,
  createRetryKey,
  createTask,
  momentText,
  Notice,
  readForm,
  SubmitButton,
  TextField,
  timezoneText,
} from "@bubblychinese/ui";
import { PackageList, Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, For, Show } from "solid-js";
import { adminClient } from "../client";
import { today } from "./money";

type Submit = SubmitEvent & { currentTarget: HTMLFormElement };
const NEW = "new";
const problemText = (failure: FailureTag) =>
  failureMessage(failure, {
    Validation:
      "Use whole numbers, write a reason, and check that the last day isn’t before the first.",
    Conflict: "That would leave less than zero lessons. Check the balance and try again.",
  });

const EITHER =
  "Either lessons are booked after that day, or less than zero lessons would be left. Check both and try again.";

// An empty or odd number becomes one the API refuses.
const whole = (text: string) => (/^[+-]?\d{1,3}$/u.test(text.trim()) ? Number(text) : 0.5);

export function PackagePanel(props: { studentId: string }) {
  const packages = createCached(["packages", props.studentId], (signal) =>
    adminClient.packages(props.studentId, signal),
  );
  const [open, setOpen] = createSignal<string>();
  const [problem, setProblem] = createSignal<string>();
  const [inTheWay, setInTheWay] = createSignal<{ times: string[]; timezone: string }>();
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const clear = () => {
    setProblem(undefined);
    setInTheWay(undefined);
  };
  const show = (id?: string) => {
    clear();
    setOpen(id);
  };
  const finish = async (result: { ok: true } | { ok: false; failure: FailureTag }) => {
    if (result.ok) {
      retry.done();
      show();
      await packages.refresh();
    } else setProblem(problemText(result.failure));
  };
  const add = (event: Submit) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const input = {
        lessons: whole(field("lessons")),
        startsOn: field("startsOn"),
        lastDay: field("lastDay"),
        reason: field("reason").trim(),
      };
      await finish(await adminClient.addPackage(props.studentId, input, retry.keyFor(input)));
    });
  };
  const change = (event: Submit, { id, lastDay }: LessonPackage) => {
    const field = readForm(event);
    void run(async () => {
      clear();
      const input = {
        lessons: whole(field("lessons")),
        lastDay: field("lastDay"),
        reason: field("reason").trim(),
      };
      const result = await adminClient.changePackage(id, input, retry.keyFor({ id, ...input }));
      if (!result.ok && result.failure === "Conflict" && input.lastDay < lastDay) {
        const [beyond, settings] = await Promise.all([
          adminClient.lessonsBeyond(id, input.lastDay),
          adminClient.settings(),
        ]);
        if (!beyond.ok || !settings.ok) {
          setProblem(EITHER);
          return;
        }
        if (beyond.value.length > 0) {
          // The last day is a day there too.
          const { timezone } = settings.value;
          const times = beyond.value.map(({ startsAt }) => momentText(startsAt, timezone));
          setInTheWay({ times, timezone });
          return;
        }
      }
      await finish(result);
    });
  };
  const Close = () => (
    <>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <Show when={inTheWay()}>
        {(lessons) => (
          <Notice tone="problem">
            <p>
              These lessons are booked after that day ({timezoneText(lessons().timezone)}). Move or
              cancel them first.
            </p>
            <ul aria-label="Lessons in the way">
              <For each={lessons().times}>{(time) => <li>{time}</li>}</For>
            </ul>
          </Notice>
        )}
      </Show>
      <SubmitButton busy={busy() && "Saving…"}>Save lessons</SubmitButton>
      <button
        type="button"
        class="bc-text-button"
        onClick={() => {
          show();
        }}
      >
        Don’t change anything
      </button>
    </>
  );
  const ChangeForm = (form: { entry: LessonPackage }) => (
    <form
      method="post"
      novalidate
      onSubmit={(event) => {
        change(event, form.entry);
      }}
      class="bc-portal-form__fields"
    >
      <TextField
        name="lessons"
        label="Add or take away lessons"
        autocomplete="off"
        value="0"
        hint="For example 1, or -1 to take one away."
      />
      <TextField
        name="lastDay"
        label="Last valid day"
        type="date"
        autocomplete="off"
        value={form.entry.lastDay}
      />
      <TextField name="reason" label="Reason, for your records" autocomplete="off" />
      <Close />
    </form>
  );
  return (
    <section class="bc-portal-section" aria-labelledby="student-packages">
      <h2 id="student-packages">Packages</h2>
      <Show
        when={packages.value()}
        fallback={<Unavailable status={packages.status()} retry={packages.refresh} />}
      >
        {(current) => (
          <>
            <Show when={current().length > 0} fallback={<p>No package yet.</p>}>
              <PackageList packages={current()}>
                {(entry) => (
                  <Show
                    when={open() === entry.id}
                    fallback={
                      <button
                        type="button"
                        class="bc-text-button"
                        onClick={() => {
                          show(entry.id);
                        }}
                      >
                        Correct lessons or last day
                      </button>
                    }
                  >
                    <ChangeForm entry={entry} />
                  </Show>
                )}
              </PackageList>
            </Show>
            <Show
              when={open() === NEW}
              fallback={
                <div class="bc-portal-actions">
                  <button
                    id="package-add"
                    type="button"
                    class={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => {
                      show(NEW);
                    }}
                  >
                    Add lessons without an order
                  </button>
                </div>
              }
            >
              <form method="post" novalidate onSubmit={add} class="bc-portal-form__fields">
                <p>For lessons bought before this portal, or as a gift.</p>
                <TextField
                  name="lessons"
                  label="Lessons left"
                  inputmode="numeric"
                  autocomplete="off"
                />
                <div class="bc-field-row bc-field-row--short">
                  <TextField
                    name="startsOn"
                    label="First day"
                    type="date"
                    autocomplete="off"
                    value={today()}
                  />
                  <TextField name="lastDay" label="Last valid day" type="date" autocomplete="off" />
                </div>
                <TextField name="reason" label="Reason, for your records" autocomplete="off" />
                <Close />
              </form>
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
