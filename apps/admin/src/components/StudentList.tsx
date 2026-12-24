import type { StudentPage } from "@bubblychinese/contracts";
import {
  createPrivate,
  createTask,
  failureMessage,
  Notice,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, For, Show } from "solid-js";
import { adminClient } from "../client";
import { IntroductionLookUp } from "./Introductions";
import { StudentStatus } from "./StudentStatus";

export function StudentList() {
  const first = createPrivate((signal) => adminClient.students(signal));
  const [later, setLater] = createSignal<StudentPage[]>([]);
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const more = (cursor: string) =>
    run(async () => {
      setProblem(undefined);
      const result = await adminClient.students(undefined, cursor);
      if (result.ok) setLater((pages) => [...pages, result.value]);
      else setProblem(failureMessage(result.failure));
    });
  return (
    <>
      <p>
        <a id="students-add" href="/students/new" class={buttonClasses({ size: "md" })}>
          Add student
        </a>
      </p>
      <Show
        when={first.value()}
        fallback={<Unavailable status={first.status()} retry={first.refresh} />}
      >
        {(page) => (
          <Show
            when={page().total > 0}
            fallback={
              <p>No students yet. Add your first one, then create an invitation link to send.</p>
            }
          >
            <ul class="bc-student-list" aria-label="Students">
              <For each={[page(), ...later()].flatMap((entry) => entry.items)}>
                {(student) => (
                  <li>
                    <a href={"/students/" + encodeURIComponent(student.id)}>{student.name}</a>
                    <StudentStatus status={student.status} />
                  </li>
                )}
              </For>
            </ul>
            <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
            <Show when={(later().at(-1) ?? page()).next}>
              {(cursor) => (
                <p>
                  <button
                    id="students-more"
                    type="button"
                    aria-disabled={busy() ? "true" : undefined}
                    class={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => void more(cursor())}
                  >
                    {busy() ? "Loading…" : "Show more"}
                  </button>
                </p>
              )}
            </Show>
          </Show>
        )}
      </Show>
      <IntroductionLookUp />
    </>
  );
}
