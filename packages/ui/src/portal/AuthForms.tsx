import type { FailureTag, Portal } from "@bubblychinese/contracts";
import { createSignal, onSettled, Show } from "solid-js";
import { portalClient } from "@bubblychinese/portal/client";
import { createFormCheck, FormCheckField } from "../components/formCheck";
import { createTask, Notice, readForm, SubmitButton, TextField } from "../components/fields";
import { PasswordField, passwordProblem } from "./PasswordField";
import { GoogleButton } from "./GoogleButton";
import { arrivalMessage, failureMessage } from "@bubblychinese/portal";
import { go, loadNewLinks, takeArrival } from "@bubblychinese/portal/navigation";

type Submit = SubmitEvent & { currentTarget: HTMLFormElement };
interface PortalProps {
  portal: Portal;
}

export function SignInForm(props: PortalProps) {
  const [problem, setProblem] = createSignal<string>();
  const [next, setNext] = createSignal<string | null>(null);
  const { busy, run } = createTask();
  onSettled(() => {
    const arrival = takeArrival();
    setNext(arrival.next);
    if (arrival.error !== null) setProblem(arrivalMessage(arrival.error, props.portal));
  });
  const submit = (event: Submit) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const result = await portalClient.signIn(field("email"), field("password"));
      if (result.ok) {
        go(next() ?? "/");
        return;
      }
      const mismatch = "That email and password don’t match. Try again or reset your password.";
      setProblem(
        failureMessage(result.failure, {
          Unauthenticated: mismatch,
          Validation: mismatch,
          Forbidden: arrivalMessage("no_access", props.portal),
        }),
      );
    });
  };
  return (
    <div class="bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <GoogleButton
        start="sign-in"
        next={next()}
        onFailure={(failure) => {
          setProblem(failureMessage(failure));
        }}
      >
        Continue with Google
      </GoogleButton>
      <p class="bc-portal-form__or">or use your password</p>
      <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
        <TextField name="email" label="Email" type="email" autocomplete="username" />
        <PasswordField label="Password" />
        <SubmitButton busy={busy() && "Signing in…"}>Sign in</SubmitButton>
      </form>
      <p class="bc-portal-form__links">
        <a id="login-recover-link" href="/recover">
          Forgot your password?
        </a>
      </p>
      <p class="bc-portal-form__note">
        {props.portal === "admin"
          ? "Only Ines can sign in here. The first time, continue with Google."
          : "New here? The student portal is by invitation. Open the link Ines sent you to set up your account."}
      </p>
    </div>
  );
}

export function RecoverForm(props: PortalProps) {
  const [sentTo, setSentTo] = createSignal<string>();
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const waitFormCheck = createFormCheck();
  const submit = (event: Submit) => {
    const field = readForm(event);
    const email = field("email").trim();
    void run(async () => {
      setProblem(undefined);
      const form = await waitFormCheck(field);
      if (!form) return;
      const result = await portalClient.requestRecovery(email, form);
      if (result.ok) setSentTo(email);
      else
        setProblem(
          failureMessage(result.failure, {
            Validation:
              props.portal === "members"
                ? "Enter your email address, or ask Ines for a link."
                : "Enter your email address.",
            // The general text promises ten minutes, but one address has a limit for the day.
            Throttled:
              props.portal === "members"
                ? "You’ve asked too often. Try again later, or ask Ines for a link."
                : "You’ve asked too often. Try again later.",
          }),
        );
    });
  };
  return (
    <Show
      when={sentTo()}
      fallback={
        <form method="post" novalidate onSubmit={submit} class="bc-portal-form">
          <FormCheckField />
          <p>Enter the email address you sign in with. We’ll send you a link.</p>
          <TextField
            name="email"
            label="Email"
            type="email"
            autocomplete="username"
            error={problem()}
          />
          <SubmitButton busy={busy() && "Sending…"}>Email me a link</SubmitButton>
          <p class="bc-portal-form__links">
            <a id="recover-login-link" href="/login">
              Back to sign in
            </a>
          </p>
        </form>
      }
    >
      {(email) => (
        <div class="bc-portal-form">
          <Notice tone="success">
            If <strong>{email()}</strong> has an account, an email is on its way. It can take a few
            minutes.
          </Notice>
          <p>
            The link works for up to 30 minutes. If nothing arrives, check your spam folder
            {props.portal === "members" && " or ask Ines for a link"}.
          </p>
          <p class="bc-portal-form__links">
            <a id="recover-login-link" href="/login">
              Back to sign in
            </a>
          </p>
        </div>
      )}
    </Show>
  );
}

export function ResetForm(_props: PortalProps) {
  const [token, setToken] = createSignal<string | null>();
  const [problem, setProblem] = createSignal<string>();
  const [outcome, setOutcome] = createSignal<"saved" | "unusable">();
  const { busy, run } = createTask();
  onSettled(() => {
    setToken(takeArrival().token);
    return loadNewLinks();
  });
  const submit = (event: Submit) => {
    const password = readForm(event)("password");
    void run(async () => {
      setProblem(passwordProblem(password));
      if (passwordProblem(password) !== undefined) return;
      const secret = token();
      const result: { ok: true } | { ok: false; failure: FailureTag } = secret
        ? await portalClient.completeRecovery(secret, password)
        : { ok: false, failure: "NotFound" };
      if (result.ok) setOutcome("saved");
      else if (result.failure === "NotFound") setOutcome("unusable");
      else setProblem(failureMessage(result.failure));
    });
  };
  return (
    <Show
      when={outcome()}
      fallback={
        <form method="post" novalidate onSubmit={submit} class="bc-portal-form">
          <p>Saving a new password signs you out on all your devices.</p>
          <PasswordField label="New password" fresh error={problem()} />
          <SubmitButton busy={busy() && "Saving…"}>Save new password</SubmitButton>
        </form>
      }
    >
      {(result) => (
        <div class="bc-portal-form">
          <Show
            when={result() === "saved"}
            fallback={
              <>
                <Notice tone="problem">This link has expired or was already used.</Notice>
                <p class="bc-portal-form__links">
                  <a id="reset-recover-link" href="/recover">
                    Get a new link
                  </a>
                </p>
              </>
            }
          >
            <Notice tone="success">Your new password is saved.</Notice>
            <p class="bc-portal-form__links">
              <a id="reset-login-link" href="/login">
                Sign in
              </a>
            </p>
          </Show>
        </div>
      )}
    </Show>
  );
}
