import { createTask, Notice, readForm, SubmitButton } from "../components/fields";
import { portalClient } from "@bubblychinese/portal/client";
import { PasswordField, passwordProblem } from "./PasswordField";
import { GoogleButton } from "./GoogleButton";
import {
  arrivalMessage,
  createCached,
  failureMessage,
  forgetAnswers,
  goToLogin,
} from "@bubblychinese/portal";
import { takeArrival } from "@bubblychinese/portal/navigation";
import { Unavailable } from "./SignedInPage";
import type { FailureTag, Methods, Portal } from "@bubblychinese/contracts";
import { createSignal, onSettled, Show } from "solid-js";

const STALE = "For your security, sign out and sign in again, then come straight back here.";

export function Settings(props: { portal: Portal }) {
  const methods = createCached(["methods"], portalClient.methods);
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const [passwordError, setPasswordError] = createSignal<string>();
  const { busy, run } = createTask();
  onSettled(() => {
    const { error } = takeArrival();
    if (error !== null) setNotice({ tone: "problem", text: arrivalMessage(error, props.portal) });
  });
  const fail = (failure: FailureTag) => {
    if (failure === "Unauthenticated") {
      forgetAnswers();
      goToLogin();
      return;
    }
    setNotice({
      tone: "problem",
      text: failureMessage(failure, {
        Forbidden: STALE,
        Conflict: "That didn’t change anything. You always need at least one way to sign in.",
      }),
    });
  };
  const save = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const password = readForm(event)("password");
    const form = event.currentTarget;
    void run(async () => {
      setNotice(undefined);
      const invalid = passwordProblem(password);
      setPasswordError(invalid);
      if (invalid !== undefined) return;
      const result = await portalClient.setPassword(password);
      if (!result.ok) {
        fail(result.failure);
        return;
      }
      form.reset();
      setNotice({
        tone: "success",
        text: "Password saved. Your other devices have been signed out.",
      });
      await methods.refresh();
    });
  };
  const remove = (method: keyof Methods) =>
    run(async () => {
      setNotice(undefined);
      const result = await portalClient.removeMethod(method);
      if (!result.ok) {
        fail(result.failure);
        return;
      }
      setNotice({
        tone: "success",
        text: method === "google" ? "Google removed." : "Password removed.",
      });
      await methods.refresh();
    });
  const RemoveButton = (button: { method: keyof Methods; label: string }) => (
    <button
      id={"settings-remove-" + button.method}
      type="button"
      class="bc-text-button"
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => void remove(button.method)}
    >
      {button.label}
    </button>
  );
  return (
    <>
      <Show when={notice()}>
        {(current) => <Notice tone={current().tone}>{current().text}</Notice>}
      </Show>
      <Show
        when={methods.value()}
        fallback={<Unavailable status={methods.status()} retry={methods.refresh} />}
      >
        {(current) => (
          <div class="bc-card-grid">
            <section class="bc-portal-section" aria-labelledby="settings-google">
              <h2 id="settings-google">Google</h2>
              <Show
                when={current().google}
                fallback={
                  <>
                    <p>Connect the Google account that uses the same email address.</p>
                    <GoogleButton start="methods" onFailure={fail}>
                      Connect Google
                    </GoogleButton>
                  </>
                }
              >
                <p>
                  {current().password
                    ? "Connected. You can sign in with Google."
                    : "Connected. This is your only way to sign in, so it can’t be removed."}
                </p>
                <Show when={current().password}>
                  <RemoveButton method="google" label="Remove Google" />
                </Show>
              </Show>
            </section>
            <section class="bc-portal-section" aria-labelledby="settings-password">
              <h2 id="settings-password">Password</h2>
              <p>
                {current().password
                  ? "Choose a new password for your account."
                  : "Add a password so you can also sign in without Google."}
              </p>
              <form method="post" novalidate onSubmit={save} class="bc-portal-form__fields">
                <PasswordField label="New password" fresh error={passwordError()} />
                <SubmitButton busy={busy() && "Saving…"}>
                  {current().password ? "Change password" : "Add password"}
                </SubmitButton>
              </form>
              <Show when={current().password && current().google}>
                <RemoveButton method="password" label="Remove password" />
              </Show>
            </section>
          </div>
        )}
      </Show>
    </>
  );
}
