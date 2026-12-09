import { Button } from "@bubbly/ui";
import { createSignal, For, Show } from "solid-js";
import { PRICING_TIERS } from "../data/content";
import type { InquiryLevel, InquiryPlan } from "../server/inquiry";

export interface BookingFormProps {
  initialPlan?: InquiryPlan;
}

interface LevelOption {
  readonly value: InquiryLevel;
  readonly label: string;
}

const LEVEL_OPTIONS: readonly LevelOption[] = [
  { value: "complete-beginner", label: "Complete Beginner (Zero Chinese yet)" },
  { value: "beginner", label: "Beginner (Know basic phrases / HSK 1–2)" },
  { value: "intermediate", label: "Intermediate (Can hold simple conversations)" },
  { value: "advanced", label: "Advanced (Fluent or professional goals)" },
];

interface FieldErrors {
  name?: string;
  email?: string;
  message?: string;
}

type SubmitState =
  | { readonly status: "idle" }
  | { readonly status: "submitting" }
  | { readonly status: "success"; readonly referenceId: string; readonly message: string }
  | { readonly status: "error"; readonly message: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BookingForm(props: BookingFormProps) {
  const [name, setName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [plan, setPlan] = createSignal<InquiryPlan>(() => props.initialPlan ?? "consultation");
  const [level, setLevel] = createSignal<InquiryLevel>("complete-beginner");
  const [message, setMessage] = createSignal("");
  const [website, setWebsite] = createSignal("");
  const [errors, setErrors] = createSignal<FieldErrors>({});
  const [submitState, setSubmitState] = createSignal<SubmitState>({ status: "idle" });

  const validateFields = (): FieldErrors => {
    const nextErrors: FieldErrors = {};
    const trimmedName = name().trim();
    const trimmedEmail = email().trim();
    const trimmedMessage = message().trim();

    if (trimmedName.length < 2) {
      nextErrors.name = "Please enter your name (at least 2 characters).";
    } else if (trimmedName.length > 100) {
      nextErrors.name = "Name must be at most 100 characters.";
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = "Please provide a valid email address.";
    }

    if (trimmedMessage.length < 10) {
      nextErrors.message = "Please share at least 10 characters about your learning goals.";
    } else if (trimmedMessage.length > 2000) {
      nextErrors.message = "Message must be at most 2000 characters.";
    }

    return nextErrors;
  };

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    const validationErrors = validateFields();
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setSubmitState({
        status: "error",
        message: "Please review the highlighted fields before sending.",
      });
      return;
    }

    setSubmitState({ status: "submitting" });

    try {
      const response = await fetch("/api/inquiry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          name: name().trim(),
          email: email().trim(),
          plan: plan(),
          level: level(),
          message: message().trim(),
          website: website(),
        }),
      });

      const data = (await response.json()) as
        | { ok: true; referenceId: string; message: string }
        | { ok: false; message?: string };

      if (!response.ok || !data.ok) {
        setSubmitState({
          status: "error",
          message:
            (!data.ok && data.message) ||
            "We couldn't submit your inquiry right now. Please try again.",
        });
        return;
      }

      setSubmitState({
        status: "success",
        referenceId: data.referenceId,
        message: data.message,
      });
      setName("");
      setEmail("");
      setMessage("");
      setWebsite("");
      setErrors({});
    } catch {
      setSubmitState({
        status: "error",
        message:
          "Network error while sending your inquiry. Please check your connection and try again.",
      });
    }
  };

  const successState = () => {
    const state = submitState();
    return state.status === "success" ? state : undefined;
  };

  const errorState = () => {
    const state = submitState();
    return state.status === "error" ? state : undefined;
  };

  return (
    <form id="booking-inquiry-form" onSubmit={handleSubmit} novalidate class="bc-panel bc-form">
      <div class="bc-form__header">
        <p class="bc-eyebrow">Learning Needs Form</p>
        <h2 class="bc-form__title">Tell Ines about your Chinese goals</h2>
        <p class="bc-form__subtitle">
          Takes less than two minutes. Ines replies personally within 24 hours with a Zoom link for
          your free consultation.
        </p>
      </div>

      <div class="bc-form__body">
        {/* Honeypot anti-spam field */}
        <div class="sr-only" aria-hidden="true">
          <label for="inquiry-website">
            Leave this field blank
            <input
              id="inquiry-website"
              name="website"
              type="text"
              tabindex={-1}
              autocomplete="off"
              value={website()}
              onInput={(event) => setWebsite(event.currentTarget.value)}
            />
          </label>
        </div>

        <div class="bc-form__row">
          <div>
            <label for="inquiry-name" class="bc-form__label">
              <span>
                Your Name <span class="bc-form__required">*</span>
              </span>
              <input
                id="inquiry-name"
                name="name"
                type="text"
                required
                autocomplete="name"
                placeholder="e.g. Alex Chen"
                value={name()}
                aria-invalid={errors().name ? "true" : "false"}
                aria-describedby={errors().name ? "inquiry-name-error" : undefined}
                onInput={(event) => setName(event.currentTarget.value)}
                class={["bc-form__control", errors().name ? "bc-form__control--error" : undefined]
                  .filter(Boolean)
                  .join(" ")}
              />
            </label>
            <Show when={errors().name}>
              {(err) => (
                <p id="inquiry-name-error" class="bc-form__error">
                  {err()}
                </p>
              )}
            </Show>
          </div>

          <div>
            <label for="inquiry-email" class="bc-form__label">
              <span>
                Email Address <span class="bc-form__required">*</span>
              </span>
              <input
                id="inquiry-email"
                name="email"
                type="email"
                required
                autocomplete="email"
                placeholder="you@example.com"
                value={email()}
                aria-invalid={errors().email ? "true" : "false"}
                aria-describedby={errors().email ? "inquiry-email-error" : undefined}
                onInput={(event) => setEmail(event.currentTarget.value)}
                class={["bc-form__control", errors().email ? "bc-form__control--error" : undefined]
                  .filter(Boolean)
                  .join(" ")}
              />
            </label>
            <Show when={errors().email}>
              {(err) => (
                <p id="inquiry-email-error" class="bc-form__error">
                  {err()}
                </p>
              )}
            </Show>
          </div>
        </div>

        <div class="bc-form__row">
          <div>
            <label for="inquiry-plan" class="bc-form__label">
              <span>Preferred Option</span>
              <select
                id="inquiry-plan"
                name="plan"
                value={plan()}
                onChange={(event) => setPlan(event.currentTarget.value as InquiryPlan)}
                class="bc-form__control bc-form__control--select"
              >
                <For each={PRICING_TIERS}>
                  {(tier) => (
                    <option value={tier.id}>
                      {tier.name} ({tier.priceUsd === 0 ? "Free" : `$${tier.priceUsd}`})
                    </option>
                  )}
                </For>
              </select>
            </label>
          </div>

          <div>
            <label for="inquiry-level" class="bc-form__label">
              <span>Current Mandarin Level</span>
              <select
                id="inquiry-level"
                name="level"
                value={level()}
                onChange={(event) => setLevel(event.currentTarget.value as InquiryLevel)}
                class="bc-form__control bc-form__control--select"
              >
                <For each={LEVEL_OPTIONS}>
                  {(option) => <option value={option.value}>{option.label}</option>}
                </For>
              </select>
            </label>
          </div>
        </div>

        <div>
          <label for="inquiry-message" class="bc-form__label">
            <span>
              What would you love to achieve with Chinese? <span class="bc-form__required">*</span>
            </span>
            <textarea
              id="inquiry-message"
              name="message"
              rows={4}
              required
              placeholder="Share your goals, time zone, Traditional vs. Simplified preference, or any upcoming trips or projects..."
              value={message()}
              aria-invalid={errors().message ? "true" : "false"}
              aria-describedby={errors().message ? "inquiry-message-error" : undefined}
              onInput={(event) => setMessage(event.currentTarget.value)}
              class={[
                "bc-form__control bc-form__control--textarea",
                errors().message ? "bc-form__control--error" : undefined,
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </label>
          <Show when={errors().message}>
            {(err) => (
              <p id="inquiry-message-error" class="bc-form__error">
                {err()}
              </p>
            )}
          </Show>
        </div>

        <div aria-live="polite" class="bc-form__status">
          <Show when={successState()}>
            {(state) => (
              <output id="inquiry-status-success" class="bc-form__alert bc-form__alert--success">
                <p class="bc-form__alert-title">Inquiry received — thank you!</p>
                <p class="bc-form__alert-text">{state().message}</p>
                <p class="bc-form__alert-ref">Reference ID: {state().referenceId}</p>
              </output>
            )}
          </Show>

          <Show when={errorState()}>
            {(state) => (
              <div
                id="inquiry-status-error"
                role="alert"
                class="bc-form__alert bc-form__alert--error"
              >
                {state().message}
              </div>
            )}
          </Show>
        </div>

        <div class="bc-form__footer">
          <Button
            id="inquiry-submit-button"
            type="submit"
            variant="coral"
            size="lg"
            disabled={submitState().status === "submitting"}
            class="bc-form__submit"
          >
            {submitState().status === "submitting" ? "Sending Inquiry..." : "Send Learning Inquiry"}
          </Button>
          <p class="bc-form__note">No payment required today. Reply within 24 hours.</p>
        </div>
      </div>
    </form>
  );
}
