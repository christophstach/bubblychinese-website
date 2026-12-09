import { Button } from "@bubblychinese/ui";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ALL_COURSES, PRICING_TIERS, SITE_META, type PricingTier } from "../data/content";
import { getCalendlyUrl } from "../lib/env";
import {
  EMAIL_PATTERN,
  INQUIRY_LIMITS,
  isInquiryLevel,
  isInquiryPlan,
  type InquiryLevel,
  type InquiryPlan,
} from "../lib/inquiry-schema";

export interface BookingFormProps {
  initialPlan?: InquiryPlan | undefined;
  initialCourse?: string | undefined;
  submitVariant?: "coral" | "primary" | "secondary" | undefined;
}

interface LevelOption {
  readonly value: InquiryLevel;
  readonly label: string;
}

const LEVEL_OPTIONS: readonly LevelOption[] = [
  { value: "complete-beginner", label: "Complete Beginner" },
  { value: "beginner", label: "Beginner (HSK 1–2)" },
  { value: "intermediate", label: "Intermediate (Conversing)" },
  { value: "advanced", label: "Advanced (Fluent / Work)" },
];

const PLAN_OPTION_LABELS: Record<PricingTier["id"], string> = {
  consultation: "Free Intro Call (30 min · Free)",
  trial: "Trial Class (50 min · $20)",
  "pack-6": "6 Classes ($38/ea · $228)",
  "pack-10": "10 Classes ($35/ea · $350)",
  "pack-24": "24 Classes ($30/ea · $720)",
};

interface FieldErrors {
  name?: string;
  email?: string;
  message?: string;
}

type SubmitState =
  | { readonly status: "idle" }
  | { readonly status: "submitting" }
  | { readonly status: "success"; readonly referenceId: string; readonly message: string }
  | { readonly status: "error"; readonly message: string; readonly showDirectFallback?: boolean };

type InquiryApiResponse =
  | { readonly ok: true; readonly referenceId: string; readonly message: string }
  | { readonly ok: false; readonly error?: string; readonly message?: string };

function parseInquiryResponse(value: unknown): InquiryApiResponse | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const ok: unknown = Reflect.get(value, "ok");
  if (ok === true) {
    const referenceId: unknown = Reflect.get(value, "referenceId");
    const message: unknown = Reflect.get(value, "message");
    if (typeof referenceId === "string" && typeof message === "string") {
      return { ok: true, referenceId, message };
    }
    return null;
  }

  if (ok === false) {
    const error: unknown = Reflect.get(value, "error");
    const message: unknown = Reflect.get(value, "message");
    return {
      ok: false,
      ...(typeof error === "string" ? { error } : {}),
      ...(typeof message === "string" ? { message } : {}),
    };
  }

  return null;
}

export function BookingForm(props: BookingFormProps) {
  const selectedCourse = createMemo(() =>
    ALL_COURSES.find((course) => course.id === props.initialCourse),
  );

  const [name, setName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [plan, setPlan] = createSignal<InquiryPlan>(() => props.initialPlan ?? "consultation");
  const [level, setLevel] = createSignal<InquiryLevel>("complete-beginner");
  const [message, setMessage] = createSignal("");
  const [honeypot, setHoneypot] = createSignal("");
  const [errors, setErrors] = createSignal<FieldErrors>({});
  const [submitState, setSubmitState] = createSignal<SubmitState>({ status: "idle" });

  const validateFields = (): FieldErrors => {
    const nextErrors: FieldErrors = {};
    const trimmedName = name().trim();
    const trimmedEmail = email().trim();
    const trimmedMessage = message().trim();

    if (trimmedName.length < INQUIRY_LIMITS.nameMin) {
      nextErrors.name = `Please enter your name (at least ${INQUIRY_LIMITS.nameMin} characters).`;
    } else if (trimmedName.length > INQUIRY_LIMITS.nameMax) {
      nextErrors.name = `Name must be at most ${INQUIRY_LIMITS.nameMax} characters.`;
    }

    if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > INQUIRY_LIMITS.emailMax) {
      nextErrors.email = "Please provide a valid email address.";
    }

    if (trimmedMessage.length < INQUIRY_LIMITS.messageMin) {
      nextErrors.message = `Please share at least ${INQUIRY_LIMITS.messageMin} characters about your learning goals.`;
    } else if (trimmedMessage.length > INQUIRY_LIMITS.messageMax) {
      nextErrors.message = `Message must be at most ${INQUIRY_LIMITS.messageMax} characters.`;
    }

    return nextErrors;
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    if (!errors()[field]) {
      return;
    }
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const focusFirstInvalidField = (validationErrors: FieldErrors) => {
    if (typeof document === "undefined") {
      return;
    }
    const targetId = validationErrors.name
      ? "inquiry-name"
      : validationErrors.email
        ? "inquiry-email"
        : validationErrors.message
          ? "inquiry-message"
          : undefined;
    if (targetId) {
      document.getElementById(targetId)?.focus();
    }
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
      focusFirstInvalidField(validationErrors);
      return;
    }

    setSubmitState({ status: "submitting" });

    try {
      const course = selectedCourse();
      const coursePrefix = course ? `[Interested in ${course.title}] ` : "";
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
          message: `${coursePrefix}${message().trim()}`.slice(0, INQUIRY_LIMITS.messageMax),
          company_fax: honeypot(),
        }),
      });

      let data: InquiryApiResponse | null = null;

      try {
        const rawData: unknown = await response.json();
        data = parseInquiryResponse(rawData);
      } catch {
        data = null;
      }

      if (!response.ok || !data || !data.ok) {
        const errorCode = data && !data.ok ? data.error : undefined;
        const isUnconfigured = response.status === 503 || errorCode === "delivery_unconfigured";
        const serverMessage =
          data && !data.ok && data.message && data.message.length > 0 ? data.message : undefined;
        setSubmitState({
          status: "error",
          message:
            serverMessage ??
            "We couldn't submit your inquiry right now. Please try again or book directly on Calendly.",
          showDirectFallback: isUnconfigured || response.status >= 500,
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
      setHoneypot("");
      setErrors({});
    } catch {
      setSubmitState({
        status: "error",
        message:
          "Network error while sending your inquiry. Please check your connection or book directly on Calendly.",
        showDirectFallback: true,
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

  const messageDescribedBy = () => {
    return [errors().message ? "inquiry-message-error" : undefined, "inquiry-message-count"]
      .filter(Boolean)
      .join(" ");
  };

  const messagePlaceholder = () => {
    const course = selectedCourse();
    return course
      ? `Share your goals for ${course.title}, time zone, and Traditional vs. Simplified preference...`
      : "Share your goals, time zone, Traditional vs. Simplified preference, or any upcoming trips or projects...";
  };

  return (
    <form
      id="booking-inquiry-form"
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      novalidate
      class="bc-panel bc-form"
    >
      <div class="bc-form__header">
        <p class="bc-eyebrow">Send a Message</p>
        <h2 class="bc-form__title">Prefer to write first?</h2>
        <p class="bc-form__subtitle">
          Share your goals or questions—Ines replies personally within 24 hours.
        </p>
        <Show when={selectedCourse()}>
          {(course) => <p class="bc-form__context-pill">Discussing course: {course().title}</p>}
        </Show>
      </div>

      <div class="bc-form__body">
        {/* Honeypot anti-spam field with non-autofill name */}
        <div class="sr-only" aria-hidden="true">
          <label for="inquiry-company-fax">
            Leave this field blank
            <input
              id="inquiry-company-fax"
              name="company_fax"
              type="text"
              tabindex={-1}
              autocomplete="new-password"
              value={honeypot()}
              onInput={(event) => {
                setHoneypot(event.currentTarget.value);
              }}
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
                maxlength={INQUIRY_LIMITS.nameMax}
                autocomplete="name"
                placeholder="e.g. Alex Chen"
                value={name()}
                aria-invalid={errors().name ? "true" : "false"}
                aria-describedby={errors().name ? "inquiry-name-error" : undefined}
                onInput={(event) => {
                  setName(event.currentTarget.value);
                  clearFieldError("name");
                }}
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
                maxlength={INQUIRY_LIMITS.emailMax}
                autocomplete="email"
                placeholder="you@example.com"
                value={email()}
                aria-invalid={errors().email ? "true" : "false"}
                aria-describedby={errors().email ? "inquiry-email-error" : undefined}
                onInput={(event) => {
                  setEmail(event.currentTarget.value);
                  clearFieldError("email");
                }}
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
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  if (isInquiryPlan(next)) {
                    setPlan(next);
                  }
                }}
                class="bc-form__control bc-form__control--select"
              >
                <For each={PRICING_TIERS}>
                  {(tier) => <option value={tier.id}>{PLAN_OPTION_LABELS[tier.id]}</option>}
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
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  if (isInquiryLevel(next)) {
                    setLevel(next);
                  }
                }}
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
              maxlength={INQUIRY_LIMITS.messageMax}
              placeholder={messagePlaceholder()}
              value={message()}
              aria-invalid={errors().message ? "true" : "false"}
              aria-describedby={messageDescribedBy()}
              onInput={(event) => {
                setMessage(event.currentTarget.value);
                clearFieldError("message");
              }}
              class={[
                "bc-form__control bc-form__control--textarea",
                errors().message ? "bc-form__control--error" : undefined,
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </label>
          <div class="bc-form__meta-row">
            <Show when={errors().message}>
              {(err) => (
                <p id="inquiry-message-error" class="bc-form__error">
                  {err()}
                </p>
              )}
            </Show>
            <p id="inquiry-message-count" class="bc-form__char-count">
              {message().length} / {INQUIRY_LIMITS.messageMax}
            </p>
          </div>
        </div>

        <div class="bc-form__status">
          <Show when={successState()}>
            {(state) => (
              <output
                id="inquiry-status-success"
                aria-live="polite"
                class="bc-form__alert bc-form__alert--success"
              >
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
                <p>{state().message}</p>
                <Show when={state().showDirectFallback}>
                  <div class="bc-form__alert-actions">
                    <a
                      href={getCalendlyUrl(plan())}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="bc-form__alert-link"
                    >
                      Schedule on Calendly ↗
                    </a>
                    <a
                      href={SITE_META.learningNeedsFormUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="bc-form__alert-link"
                    >
                      Open Google Learning Needs Form ↗
                    </a>
                  </div>
                </Show>
              </div>
            )}
          </Show>
        </div>

        <div class="bc-form__footer">
          <Button
            id="inquiry-submit-button"
            type="submit"
            variant={props.submitVariant ?? "secondary"}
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
