import type { Student } from "@bubblychinese/contracts";
import {
  createPrivate,
  createTask,
  failureMessage,
  Notice,
  readForm,
  SubmitButton,
  TextField,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";
import { adminClient, type StudentUpdate } from "../client";
import { IntroductionPanel } from "./Introductions";
import { InvitationPanel } from "./InvitationPanel";
import { LessonOverview } from "./LessonOverview";
import { PackagePanel } from "./PackagePanel";
import { ResetPanel } from "./ResetPanel";
import { StudentStatus } from "./StudentStatus";

type Submit = SubmitEvent & { currentTarget: HTMLFormElement };

function Access(props: {
  student: Student;
  busy: boolean;
  change: (change: StudentUpdate, reason: string) => Promise<boolean>;
}) {
  const [confirming, setConfirming] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const suspend = (event: Submit) => {
    const reason = readForm(event)("reason").trim();
    setError(reason === "" ? "Write a short reason." : undefined);
    if (reason !== "")
      void props.change({ suspended: true }, reason).then((changed) => {
        if (changed) setConfirming(false);
      });
  };
  return (
    <section class="bc-portal-section" aria-labelledby="student-access">
      <h2 id="student-access">Access</h2>
      <Show
        when={props.student.status !== "suspended"}
        fallback={
          <>
            <p>This student can’t sign in. Their records are kept.</p>
            <div class="bc-portal-actions">
              <button
                id="student-restore"
                type="button"
                aria-disabled={props.busy ? "true" : undefined}
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                onClick={() => void props.change({ suspended: false }, "Access restored")}
              >
                Restore access
              </button>
            </div>
          </>
        }
      >
        <p>Suspending signs the student out and blocks new sign-ins. You can undo it.</p>
        <Show
          when={confirming()}
          fallback={
            <button
              id="student-suspend"
              type="button"
              class="bc-text-button"
              onClick={() => {
                setConfirming(true);
              }}
            >
              Suspend access…
            </button>
          }
        >
          <form method="post" novalidate onSubmit={suspend} class="bc-portal-form__fields">
            <TextField
              name="reason"
              label="Reason, for your records"
              autocomplete="off"
              error={error()}
            />
            <SubmitButton busy={props.busy && "Suspending…"}>Suspend access</SubmitButton>
            <button
              type="button"
              class="bc-text-button"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep access
            </button>
          </form>
        </Show>
      </Show>
    </section>
  );
}

export function StudentDetail(props: { id: string }) {
  const student = createPrivate((signal) => adminClient.student(props.id, signal));
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const { busy, run } = createTask();
  const change = async (update: StudentUpdate, reason: string) => {
    let changed = false;
    await run(async () => {
      setNotice(undefined);
      const result = await adminClient.changeStudent(props.id, update, reason);
      changed = result.ok;
      setNotice(
        result.ok
          ? { tone: "success", text: "Saved." }
          : {
              tone: "problem",
              text: failureMessage(result.failure, {
                Validation: "Enter a name and a complete email address.",
              }),
            },
      );
      if (result.ok) await student.refresh();
    });
    return changed;
  };
  const save = (event: Submit) => {
    const field = readForm(event);
    void change({ name: field("name").trim(), email: field("email").trim() }, "Details corrected");
  };
  return (
    <>
      <p class="bc-portal-form__links">
        <a id="student-back" href="/students">
          All students
        </a>
      </p>
      <Show when={notice()}>
        {(current) => <Notice tone={current().tone}>{current().text}</Notice>}
      </Show>
      <Show
        when={student.value()}
        fallback={<Unavailable status={student.status()} retry={student.refresh} />}
      >
        {(current) => (
          <>
            <dl class="bc-portal-facts">
              <div>
                <dt>Name</dt>
                <dd>{current().name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{current().email}</dd>
              </div>
              <div>
                <dt>Account</dt>
                <dd>
                  <StudentStatus status={current().status} />
                </dd>
              </div>
            </dl>
            <LessonOverview
              student={{ id: props.id, suspended: current().status === "suspended" }}
            />
            <PackagePanel studentId={props.id} />
            {/* Another address can have used something else. */}
            <Show keyed when={current().email}>
              {(email) => <IntroductionPanel email={email} />}
            </Show>
            <Show when={current().status === "pending"}>
              <InvitationPanel studentId={props.id} email={current().email} />
            </Show>
            <Show when={current().status === "active"}>
              <ResetPanel studentId={props.id} />
            </Show>
            <section class="bc-portal-section" aria-labelledby="student-details">
              <h2 id="student-details">Details</h2>
              <form method="post" novalidate onSubmit={save} class="bc-portal-form__fields">
                <TextField name="name" label="Name" autocomplete="off" value={current().name} />
                <TextField
                  name="email"
                  label="Email"
                  type="email"
                  autocomplete="off"
                  value={current().email}
                  hint="This is where you reach the student. It doesn’t change how they sign in."
                />
                <SubmitButton busy={busy() && "Saving…"}>Save details</SubmitButton>
              </form>
            </section>
            <Access student={current()} busy={busy()} change={change} />
          </>
        )}
      </Show>
    </>
  );
}
