import type { AcademySettings } from "@bubblychinese/contracts";
import { METHOD_NAMES, PAYMENT_METHODS } from "@bubblychinese/contracts/offers";
import { createCached, failureMessage } from "@bubblychinese/portal";
import { createTask, Notice, readForm, SubmitButton, TextField } from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { adminClient } from "../client";

function TextArea(props: { name: string; label: string; value: string }) {
  const id = createUniqueId();
  return (
    <div class="bc-field">
      <label for={id} class="bc-field__label">
        {props.label}
      </label>
      <textarea
        id={id}
        name={props.name}
        maxlength={2000}
        rows={4}
        class="bc-field__input bc-text-area"
      >
        {props.value}
      </textarea>
    </div>
  );
}

export function PaymentSettings() {
  const settings = createCached(["settings"], adminClient.settings);
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const { busy, run } = createTask();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    const input: AcademySettings = {
      timezone: field("timezone").trim(),
      wise: field("wise").trim(),
      paypal: field("paypal").trim(),
      bank: field("bank").trim(),
    };
    void run(async () => {
      setNotice(undefined);
      const result = await adminClient.saveSettings(input);
      setNotice(
        result.ok
          ? { tone: "success", text: "Saved." }
          : {
              tone: "problem",
              text: failureMessage(result.failure, {
                Validation:
                  "Enter a timezone such as Asia/Taipei, and at most 2,000 characters per text.",
              }),
            },
      );
    });
  };
  return (
    <Show
      when={settings.value()}
      fallback={<Unavailable status={settings.status()} retry={settings.refresh} />}
    >
      {(current) => (
        <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
          <section class="bc-portal-section" aria-labelledby="settings-payment">
            <h2 id="settings-payment">How students pay you</h2>
            <p>
              Write what a student needs to pay you, for example your account details. It goes into
              the message you copy from an order and never appears on the website.
            </p>
            <div class="bc-card-grid">
              <For each={PAYMENT_METHODS}>
                {(method) => (
                  <TextArea name={method} label={METHOD_NAMES[method]} value={current()[method]} />
                )}
              </For>
            </div>
          </section>
          <section class="bc-portal-section" aria-labelledby="settings-timezone">
            <h2 id="settings-timezone">Where you teach</h2>
            <TextField
              name="timezone"
              label="Your timezone"
              autocomplete="off"
              value={current().timezone}
              hint="Packages end at midnight here. A change applies to new packages only."
            />
          </section>
          <div class="bc-save-bar">
            <Show when={notice()}>
              {(message) => <Notice tone={message().tone}>{message().text}</Notice>}
            </Show>
            <p>Saves the payment details and your timezone together.</p>
            <SubmitButton busy={busy() && "Saving…"}>Save</SubmitButton>
          </div>
        </form>
      )}
    </Show>
  );
}
