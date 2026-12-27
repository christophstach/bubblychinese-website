import type { Portal } from "@bubblychinese/contracts";
import { buttonClasses } from "../components/buttonClasses";
import { createTask, Notice, readForm, SubmitButton, TextField } from "../components/fields";
import { portalClient } from "@bubblychinese/portal/client";
import { PasswordField, passwordProblem } from "./PasswordField";
import { GoogleButton } from "./GoogleButton";
import { arrivalMessage, failureMessage, portalName } from "@bubblychinese/portal";
import { go, loadNewLinks, takeArrival } from "@bubblychinese/portal/navigation";
import { createSignal, Match, onSettled, Show, Switch } from "solid-js";

type Step = "reading" | "no-link" | "invited" | "choose";
const UNUSABLE =
  "This link has expired, was already used, or was replaced by a newer one. Ask Ines for a new one.";

export function Activation(props: { portal: Portal }) {
  const [step, setStep] = createSignal<Step>("reading");
  const [email, setEmail] = createSignal<string>();
  const [problem, setProblem] = createSignal<string>();
  const [passwordError, setPasswordError] = createSignal<string>();
  const { busy, run } = createTask();
  // Kept in memory only. Reloading the page needs the email link again.
  let token: string | null = null;

  onSettled(() => {
    const arrival = takeArrival();
    ({ token } = arrival);
    if (token !== null) setStep("invited");
    // Back from Google. The browser may still hold the invitation it opened.
    else if (arrival.error !== null) setStep("choose");
    else setStep("no-link");
    if (arrival.error !== null) setProblem(arrivalMessage(arrival.error, props.portal));
    return loadNewLinks();
  });

  const open = () =>
    run(async () => {
      setProblem(undefined);
      const result = await portalClient.exchange(token ?? "");
      if (result.ok) {
        setEmail(result.value.email);
        setStep("choose");
      } else setProblem(failureMessage(result.failure, { NotFound: UNUSABLE }));
    });

  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const password = field("password");
      const invalid = passwordProblem(password);
      setPasswordError(invalid);
      if (invalid !== undefined) return;
      const result = await portalClient.enroll(
        password,
        props.portal === "admin" ? field("name") : undefined,
      );
      if (!result.ok) {
        setProblem(
          failureMessage(result.failure, {
            NotFound: UNUSABLE,
            Unauthenticated:
              "You already have an account with this address. Enter its current password.",
            Conflict:
              "This address may already sign in with Google. Try Continue with Google, or ask Ines for help.",
          }),
        );
        return;
      }
      const address = email();
      const signedIn = address !== undefined && (await portalClient.signIn(address, password)).ok;
      go(signedIn ? "/" : "/login");
    });
  };

  return (
    <div class="bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <Switch>
        <Match when={step() === "reading"}>
          <p>Checking your link…</p>
        </Match>
        <Match when={step() === "no-link"}>
          <p>
            Open the link in your invitation to set up your account. If you already have one, sign
            in.
          </p>
          <p class="bc-portal-form__links">
            <a id="activate-login-link" href="/login">
              Go to sign in
            </a>
          </p>
        </Match>
        <Match when={step() === "invited"}>
          <p>
            You’ve been invited to the {portalName(props.portal)} of Bubbly Chinese Academy. The
            link works once.
          </p>
          <button
            id="activate-open"
            type="button"
            aria-disabled={busy() ? "true" : undefined}
            class={buttonClasses({ size: "md", class: "bc-btn--full" })}
            onClick={() => void open()}
          >
            {busy() ? "Opening…" : "Open my invitation"}
          </button>
        </Match>
        <Match when={step() === "choose"}>
          <Show
            when={email()}
            fallback={<p>Choose how you’d like to sign in. This accepts your invitation.</p>}
          >
            {(address) => (
              <p>
                Choose how <strong>{address()}</strong> will sign in. This accepts your invitation.
              </p>
            )}
          </Show>
          <GoogleButton
            start="enroll"
            onFailure={(failure) => {
              setProblem(failureMessage(failure, { NotFound: UNUSABLE }));
            }}
          >
            Continue with Google
          </GoogleButton>
          <p class="bc-portal-form__or">or create a password</p>
          <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
            <Show when={props.portal === "admin"}>
              <TextField name="name" label="Your name" autocomplete="name" />
            </Show>
            {/* Lets password managers save the password with the right address. */}
            <input type="hidden" name="username" autocomplete="username" value={email() ?? ""} />
            <PasswordField label="Password" fresh error={passwordError()} />
            <SubmitButton busy={busy() && "Creating…"}>Create account</SubmitButton>
          </form>
        </Match>
      </Switch>
    </div>
  );
}
