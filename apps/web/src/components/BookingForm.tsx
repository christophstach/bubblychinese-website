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

  const inputBaseClass =
    "mt-1.5 block w-full min-h-11 rounded-2xl border bg-cream/60 px-4 py-2.5 font-sans text-base text-ink placeholder:text-ink-muted/80 transition-colors duration-150 focus:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-caramel-dark";

  const successState = () => {
    const state = submitState();
    return state.status === "success" ? state : undefined;
  };

  const errorState = () => {
    const state = submitState();
    return state.status === "error" ? state : undefined;
  };

  return (
    <form
      id="booking-inquiry-form"
      onSubmit={handleSubmit}
      novalidate
      class="warm-panel rounded-3xl p-6 sm:p-8"
    >
      <div class="border-b border-border pb-5">
        <p class="editorial-eyebrow">Learning Needs Form</p>
        <h2 class="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl">
          Tell Ines about your Chinese goals
        </h2>
        <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
          Takes less than two minutes. Ines replies personally within 24 hours with a Zoom link for
          your free consultation.
        </p>
      </div>

      <div class="mt-6 space-y-5">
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

        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <label for="inquiry-name" class="block font-sans text-sm font-semibold text-ink">
              <span>
                Your Name <span class="text-coral-ink">*</span>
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
                class={[
                  inputBaseClass,
                  "font-normal",
                  errors().name ? "border-coral-dark" : "border-border hover:border-caramel/60",
                ].join(" ")}
              />
            </label>
            <Show when={errors().name}>
              {(err) => (
                <p
                  id="inquiry-name-error"
                  class="mt-1.5 font-sans text-xs font-medium text-coral-ink"
                >
                  {err()}
                </p>
              )}
            </Show>
          </div>

          <div>
            <label for="inquiry-email" class="block font-sans text-sm font-semibold text-ink">
              <span>
                Email Address <span class="text-coral-ink">*</span>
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
                class={[
                  inputBaseClass,
                  "font-normal",
                  errors().email ? "border-coral-dark" : "border-border hover:border-caramel/60",
                ].join(" ")}
              />
            </label>
            <Show when={errors().email}>
              {(err) => (
                <p
                  id="inquiry-email-error"
                  class="mt-1.5 font-sans text-xs font-medium text-coral-ink"
                >
                  {err()}
                </p>
              )}
            </Show>
          </div>
        </div>

        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <label for="inquiry-plan" class="block font-sans text-sm font-semibold text-ink">
              <span>Preferred Option</span>
              <select
                id="inquiry-plan"
                name="plan"
                value={plan()}
                onChange={(event) => setPlan(event.currentTarget.value as InquiryPlan)}
                class={`${inputBaseClass} cursor-pointer border-border font-normal hover:border-caramel/60`}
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
            <label for="inquiry-level" class="block font-sans text-sm font-semibold text-ink">
              <span>Current Mandarin Level</span>
              <select
                id="inquiry-level"
                name="level"
                value={level()}
                onChange={(event) => setLevel(event.currentTarget.value as InquiryLevel)}
                class={`${inputBaseClass} cursor-pointer border-border font-normal hover:border-caramel/60`}
              >
                <For each={LEVEL_OPTIONS}>
                  {(option) => <option value={option.value}>{option.label}</option>}
                </For>
              </select>
            </label>
          </div>
        </div>

        <div>
          <label for="inquiry-message" class="block font-sans text-sm font-semibold text-ink">
            <span>
              What would you love to achieve with Chinese? <span class="text-coral-ink">*</span>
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
                inputBaseClass,
                "min-h-28 resize-y font-normal",
                errors().message ? "border-coral-dark" : "border-border hover:border-caramel/60",
              ].join(" ")}
            />
          </label>
          <Show when={errors().message}>
            {(err) => (
              <p
                id="inquiry-message-error"
                class="mt-1.5 font-sans text-xs font-medium text-coral-ink"
              >
                {err()}
              </p>
            )}
          </Show>
        </div>

        <div aria-live="polite" class="min-h-2">
          <Show when={successState()}>
            {(state) => (
              <output
                id="inquiry-status-success"
                class="block rounded-2xl border border-caramel/40 bg-caramel-soft/75 px-5 py-4 font-sans text-sm text-ink"
              >
                <p class="font-semibold text-ink">Inquiry received — thank you!</p>
                <p class="mt-1 text-ink-secondary">{state().message}</p>
                <p class="mt-2 font-mono text-xs font-semibold text-caramel-ink">
                  Reference ID: {state().referenceId}
                </p>
              </output>
            )}
          </Show>

          <Show when={errorState()}>
            {(state) => (
              <div
                id="inquiry-status-error"
                role="alert"
                class="rounded-2xl border border-coral/40 bg-coral-soft px-5 py-4 font-sans text-sm font-medium text-coral-ink"
              >
                {state().message}
              </div>
            )}
          </Show>
        </div>

        <div class="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <Button
            id="inquiry-submit-button"
            type="submit"
            variant="coral"
            size="lg"
            disabled={submitState().status === "submitting"}
            class="w-full sm:w-auto"
          >
            {submitState().status === "submitting" ? "Sending Inquiry..." : "Send Learning Inquiry"}
          </Button>
          <p class="font-sans text-xs text-ink-muted">
            No payment required today. Reply within 24 hours.
          </p>
        </div>
      </div>
    </form>
  );
}
