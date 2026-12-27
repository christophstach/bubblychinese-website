import type { Student } from "@bubblychinese/contracts";
import { createCached, createLeft, failureMessage } from "@bubblychinese/portal";
import {
  buttonClasses,
  createRetryKey,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { visit } from "@bubblychinese/portal/navigation";
import { createSignal, Show } from "solid-js";
import { adminClient, type StudentUpdate } from "../client";
import { IntroductionPanel } from "./Introductions";
import { InvitationPanel } from "./InvitationPanel";
import { LessonOverview } from "./LessonOverview";
import { PackagePanel } from "./PackagePanel";
import { ResetPanel } from "./ResetPanel";
import { Initial, StudentStatus } from "./StudentStatus";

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

function Removal(props: { student: Student }) {
  const [confirming, setConfirming] = createSignal(false);
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const left = createLeft();
  const { keyFor } = createRetryKey();
  const remove = (event: Submit) => {
    event.preventDefault();
    void run(async () => {
      setProblem(undefined);
      const { id } = props.student;
      const result = await adminClient.deleteStudent(id, keyFor({ id }));
      if (left()) return;
      if (result.ok) visit("/students");
      else
        setProblem(
          failureMessage(result.failure, {
            Conflict:
              "This student can’t be deleted right now, because one of their lessons is still changing in Google Calendar. Wait a few minutes, check Today, then try again.",
            TemporaryFailure:
              "That didn’t finish. Check that Google Calendar is connected, then try again.",
          }),
        );
    });
  };
  return (
    <section class="bc-portal-section" aria-labelledby="student-removal">
      <h2 id="student-removal">Delete student</h2>
      <p>
        This also deletes their orders, payments, packages and lessons. If you still need those for
        your records, suspend their access instead.
      </p>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <Show
        when={confirming()}
        fallback={
          <button
            id="student-delete"
            type="button"
            class="bc-text-button"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Delete student…
          </button>
        }
      >
        <form method="post" novalidate onSubmit={remove} class="bc-portal-form__fields">
          <p>
            This deletes {props.student.name}, their sign-in and all their orders, payments,
            packages and lessons for good. Upcoming lessons are cancelled, and Google emails the
            student about it. You can’t undo this.
          </p>
          <SubmitButton busy={busy() && "Deleting…"}>Delete for good</SubmitButton>
          <button
            type="button"
            class="bc-text-button"
            onClick={() => {
              setConfirming(false);
              setProblem(undefined);
            }}
          >
            Keep student
          </button>
        </form>
      </Show>
    </section>
  );
}

export function StudentDetail(props: { id: string }) {
  const student = createCached(["student", props.id], (signal) =>
    adminClient.student(props.id, signal),
  );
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
      <Show when={notice()}>
        {(current) => <Notice tone={current().tone}>{current().text}</Notice>}
      </Show>
      <Show
        when={student.value()}
        fallback={<Unavailable status={student.status()} retry={student.refresh} />}
      >
        {(current) => (
          <>
            <div class="bc-portal-card bc-person">
              <Initial name={current().name} />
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
            </div>
            <div class="bc-columns">
              <div class="bc-column bc-column--wide">
                <LessonOverview
                  student={{ id: props.id, suspended: current().status === "suspended" }}
                />
              </div>
              <div class="bc-column">
                <PackagePanel studentId={props.id} />
                {/* Another address can have used something else. */}
                <Show keyed when={current().email}>
                  {(email) => <IntroductionPanel email={email} studentId={props.id} />}
                </Show>
                <Show when={current().status === "pending"}>
                  <InvitationPanel
                    studentId={props.id}
                    email={current().email}
                    onAccepted={() => void student.reload()}
                  />
                </Show>
                <Show when={current().status === "active"}>
                  <ResetPanel studentId={props.id} />
                </Show>
              </div>
            </div>
            <div class="bc-card-grid">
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
              <Removal student={current()} />
            </div>
          </>
        )}
      </Show>
    </>
  );
}
