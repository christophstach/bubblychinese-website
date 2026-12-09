import { Context, Data, Effect, Layer, Schema } from "effect";

export const INQUIRY_PLANS = ["consultation", "trial", "pack-6", "pack-10", "pack-24"] as const;

export const INQUIRY_LEVELS = [
  "complete-beginner",
  "beginner",
  "intermediate",
  "advanced",
] as const;

export type InquiryPlan = (typeof INQUIRY_PLANS)[number];
export type InquiryLevel = (typeof INQUIRY_LEVELS)[number];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const InquirySchema = Schema.Struct({
  name: Schema.Trim.pipe(
    Schema.check(
      Schema.isMinLength(2, { message: "Name must be at least 2 characters." }),
      Schema.isMaxLength(100, { message: "Name must be at most 100 characters." }),
    ),
  ),
  email: Schema.Trim.pipe(
    Schema.check(
      Schema.isPattern(EMAIL_PATTERN, {
        message: "Please provide a valid email address.",
      }),
    ),
  ),
  plan: Schema.Literals(INQUIRY_PLANS),
  level: Schema.Literals(INQUIRY_LEVELS),
  message: Schema.Trim.pipe(
    Schema.check(
      Schema.isMinLength(10, {
        message: "Please share at least 10 characters about your learning goals.",
      }),
      Schema.isMaxLength(2000, {
        message: "Message must be at most 2000 characters.",
      }),
    ),
  ),
  website: Schema.optional(Schema.String),
});

export type InquiryInput = typeof InquirySchema.Type;

export interface InquiryResult {
  readonly ok: true;
  readonly referenceId: string;
  readonly receivedAt: string;
  readonly message: string;
}

export class InquiryValidationError extends Data.TaggedError("InquiryValidationError")<{
  readonly message: string;
  readonly details?: string;
}> {}

export class InquirySpamError extends Data.TaggedError("InquirySpamError")<{
  readonly message: string;
}> {}

export class InquiryDeliveryError extends Data.TaggedError("InquiryDeliveryError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type InquiryError = InquiryValidationError | InquirySpamError | InquiryDeliveryError;

export interface InquiryNotifierService {
  readonly notify: (
    inquiry: InquiryInput,
    referenceId: string,
  ) => Effect.Effect<void, InquiryDeliveryError>;
}

export class InquiryNotifier extends Context.Service<InquiryNotifier, InquiryNotifierService>()(
  "bubbly/InquiryNotifier",
) {}

export const ConsoleInquiryNotifierLive: Layer.Layer<InquiryNotifier> = Layer.succeed(
  InquiryNotifier,
  {
    notify: (inquiry, referenceId) =>
      Effect.try({
        try: () => {
          console.info("[BubblyChinese:Inquiry]", {
            referenceId,
            name: inquiry.name,
            email: inquiry.email,
            plan: inquiry.plan,
            level: inquiry.level,
            messagePreview: inquiry.message.slice(0, 120),
          });
        },
        catch: (cause) =>
          new InquiryDeliveryError({
            message: "Unable to record inquiry notification.",
            cause,
          }),
      }),
  },
);

const decodeInquiry = Schema.decodeUnknownEffect(InquirySchema);

function generateReferenceId(): string {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8).toUpperCase()
      : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `BC-${randomPart}`;
}

export function submitInquiry(
  input: unknown,
): Effect.Effect<InquiryResult, InquiryError, InquiryNotifier> {
  return Effect.gen(function* () {
    const inquiry = yield* decodeInquiry(input).pipe(
      Effect.mapError(
        (error) =>
          new InquiryValidationError({
            message: "Please check your inquiry details and try again.",
            details: error.message,
          }),
      ),
    );

    if (inquiry.website !== undefined && inquiry.website.trim().length > 0) {
      return yield* new InquirySpamError({
        message: "Submission could not be processed.",
      });
    }

    const referenceId = generateReferenceId();
    const receivedAt = new Date().toISOString();
    const notifier = yield* InquiryNotifier;

    yield* notifier.notify(inquiry, referenceId);

    return {
      ok: true as const,
      referenceId,
      receivedAt,
      message: "Thanks for reaching out! Ines will reply within 24 hours to schedule your call.",
    };
  });
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
    },
  });
}

export async function handleInquiryRequest(
  request: Request,
  layer: Layer.Layer<InquiryNotifier> = ConsoleInquiryNotifierLive,
): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") {
    return jsonResponse(
      {
        ok: false,
        error: "method_not_allowed",
        message: "Only POST requests are supported.",
      },
      405,
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "validation_error",
        message: "Request body must be valid JSON.",
      },
      400,
    );
  }

  const program = submitInquiry(payload).pipe(
    Effect.map((result) => jsonResponse(result, 200)),
    Effect.catchTags({
      InquiryValidationError: (error) =>
        Effect.succeed(
          jsonResponse(
            {
              ok: false,
              error: "validation_error",
              message: error.message,
              details: error.details,
            },
            400,
          ),
        ),
      InquirySpamError: (error) =>
        Effect.succeed(
          jsonResponse(
            {
              ok: false,
              error: "spam_rejected",
              message: error.message,
            },
            400,
          ),
        ),
      InquiryDeliveryError: (error) =>
        Effect.succeed(
          jsonResponse(
            {
              ok: false,
              error: "delivery_error",
              message: error.message,
            },
            500,
          ),
        ),
    }),
    Effect.provide(layer),
  );

  return Effect.runPromise(program);
}
