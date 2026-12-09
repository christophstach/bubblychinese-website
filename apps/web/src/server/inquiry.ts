import { Context, Data, Effect, Layer, Schema } from "effect";
import {
  EMAIL_PATTERN,
  INQUIRY_LEVELS,
  INQUIRY_LIMITS,
  INQUIRY_PLANS,
  type InquiryLevel,
  type InquiryPlan,
} from "../lib/inquiry-schema";

export { INQUIRY_LEVELS, INQUIRY_LIMITS, INQUIRY_PLANS, type InquiryLevel, type InquiryPlan };

const NO_NEWLINES_PATTERN = /^[^\r\n]+$/u;

export const InquirySchema = Schema.Struct({
  name: Schema.Trim.pipe(
    Schema.check(
      Schema.isMinLength(INQUIRY_LIMITS.nameMin, {
        message: `Name must be at least ${INQUIRY_LIMITS.nameMin} characters.`,
      }),
      Schema.isMaxLength(INQUIRY_LIMITS.nameMax, {
        message: `Name must be at most ${INQUIRY_LIMITS.nameMax} characters.`,
      }),
      Schema.isPattern(NO_NEWLINES_PATTERN, {
        message: "Name cannot contain line breaks.",
      }),
    ),
  ),
  email: Schema.Trim.pipe(
    Schema.check(
      Schema.isMaxLength(INQUIRY_LIMITS.emailMax, {
        message: `Email must be at most ${INQUIRY_LIMITS.emailMax} characters.`,
      }),
      Schema.isPattern(EMAIL_PATTERN, {
        message: "Please provide a valid email address.",
      }),
      Schema.isPattern(NO_NEWLINES_PATTERN, {
        message: "Email cannot contain line breaks.",
      }),
    ),
  ),
  plan: Schema.Literals(INQUIRY_PLANS),
  level: Schema.Literals(INQUIRY_LEVELS),
  message: Schema.Trim.pipe(
    Schema.check(
      Schema.isMinLength(INQUIRY_LIMITS.messageMin, {
        message: `Please share at least ${INQUIRY_LIMITS.messageMin} characters about your learning goals.`,
      }),
      Schema.isMaxLength(INQUIRY_LIMITS.messageMax, {
        message: `Message must be at most ${INQUIRY_LIMITS.messageMax} characters.`,
      }),
    ),
  ),
  company_fax: Schema.optional(Schema.String),
  website: Schema.optional(Schema.String),
  turnstileToken: Schema.optional(Schema.String),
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

export class InquiryUnconfiguredError extends Data.TaggedError("InquiryUnconfiguredError")<{
  readonly message: string;
}> {}

export class InquiryDeliveryError extends Data.TaggedError("InquiryDeliveryError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type InquiryError =
  | InquiryValidationError
  | InquirySpamError
  | InquiryUnconfiguredError
  | InquiryDeliveryError;

export interface InquiryNotifierService {
  readonly notify: (
    inquiry: InquiryInput,
    referenceId: string,
  ) => Effect.Effect<void, InquiryDeliveryError | InquiryUnconfiguredError>;
}

export class InquiryNotifier extends Context.Service<InquiryNotifier, InquiryNotifierService>()(
  "bubbly/InquiryNotifier",
) {}

export interface CloudflareEmailAddress {
  readonly name: string;
  readonly email: string;
}

export interface CloudflareEmailSendMessage {
  readonly from: string | CloudflareEmailAddress;
  readonly to: string | string[];
  readonly subject: string;
  readonly replyTo?: string | CloudflareEmailAddress;
  readonly headers?: Record<string, string>;
  readonly text?: string;
  readonly html?: string;
}

export interface CloudflareSendEmailBinding {
  readonly send: (message: CloudflareEmailSendMessage) => Promise<unknown>;
}

export function isCloudflareSendEmailBinding(value: unknown): value is CloudflareSendEmailBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { send?: unknown }).send === "function"
  );
}

const DEFAULT_SENDER_NAME = "Bubbly Chinese";
const DEFAULT_SENDER_EMAIL = "noreply@bubblychinese.academy";

export function parseInquirySenderAddress(raw?: string): CloudflareEmailAddress {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return { name: DEFAULT_SENDER_NAME, email: DEFAULT_SENDER_EMAIL };
  }

  const angleMatch = /^(.*?)<([^<>\s]+@[^<>\s]+)>\s*$/u.exec(trimmed);
  if (angleMatch) {
    const rawName = (angleMatch[1] ?? "")
      .trim()
      .replaceAll(/^["']|["']$/gu, "")
      .trim();
    const email = (angleMatch[2] ?? "").trim();
    return {
      name: rawName || DEFAULT_SENDER_NAME,
      email: email || DEFAULT_SENDER_EMAIL,
    };
  }

  return {
    name: DEFAULT_SENDER_NAME,
    email: trimmed,
  };
}

function extractEmailAddress(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return undefined;
  }

  const angleMatch = /<([^<>\s]+@[^<>\s]+)>/u.exec(trimmed);
  const extracted = angleMatch?.[1]?.trim();
  return extracted && extracted.length > 0 ? extracted : trimmed;
}

export interface InquiryRuntimeEnv {
  readonly INQUIRY_EMAIL?: CloudflareSendEmailBinding;
  readonly INQUIRY_TO_EMAIL?: string;
  readonly INQUIRY_FROM_EMAIL?: string;
  readonly INQUIRY_WEBHOOK_URL?: string;
  readonly TURNSTILE_SECRET_KEY?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildInquiryEmailHtml(inquiry: InquiryInput, referenceId: string): string {
  const rows = [
    ["Reference ID", referenceId],
    ["Name", inquiry.name],
    ["Email", inquiry.email],
    ["Preferred Option", inquiry.plan],
    ["Mandarin Level", inquiry.level],
  ]
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#3A2618;">${escapeHtml(label ?? "")}</td><td style="padding:6px 0;color:#6B5442;">${escapeHtml(value ?? "")}</td></tr>`,
    )
    .join("");

  return [
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#FAF6EE;color:#3A2618;border-radius:12px;">`,
    `<h2 style="margin:0 0 16px;">New Bubbly Chinese Inquiry</h2>`,
    `<table style="border-collapse:collapse;width:100%;margin-bottom:16px;">${rows}</table>`,
    `<div style="background:#FFFDF9;border:1px solid #E8DEC9;border-radius:8px;padding:16px;white-space:pre-wrap;line-height:1.6;">${escapeHtml(inquiry.message)}</div>`,
    `</div>`,
  ].join("");
}

function buildInquiryEmailText(inquiry: InquiryInput, referenceId: string): string {
  return [
    `New Bubbly Chinese Inquiry (${referenceId})`,
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Preferred Option: ${inquiry.plan}`,
    `Mandarin Level: ${inquiry.level}`,
    "",
    "Message:",
    inquiry.message,
  ].join("\n");
}

export function createInquiryNotifierLayer(
  env: InquiryRuntimeEnv,
  fetchImpl: typeof fetch = fetch,
): Layer.Layer<InquiryNotifier> {
  const emailBinding = isCloudflareSendEmailBinding(env.INQUIRY_EMAIL)
    ? env.INQUIRY_EMAIL
    : undefined;
  const toEmail = extractEmailAddress(env.INQUIRY_TO_EMAIL);
  const fromAddress = parseInquirySenderAddress(env.INQUIRY_FROM_EMAIL);
  const webhookUrl = env.INQUIRY_WEBHOOK_URL?.trim();

  const hasCloudflareEmail = Boolean(emailBinding && toEmail);
  const hasWebhook = Boolean(webhookUrl);

  return Layer.succeed(InquiryNotifier, {
    notify: (inquiry, referenceId) =>
      Effect.gen(function* () {
        if (!hasCloudflareEmail && !hasWebhook) {
          return yield* new InquiryUnconfiguredError({
            message:
              "Direct inquiry email delivery is currently being configured. Please book directly on Calendly or use the Google Learning Needs Form.",
          });
        }

        if (hasCloudflareEmail && emailBinding && toEmail) {
          yield* Effect.tryPromise({
            try: () =>
              emailBinding.send({
                from: fromAddress,
                to: toEmail,
                replyTo: {
                  name: inquiry.name,
                  email: inquiry.email,
                },
                subject: `[Bubbly Chinese] ${inquiry.plan} inquiry from ${inquiry.name} (${referenceId})`,
                html: buildInquiryEmailHtml(inquiry, referenceId),
                text: buildInquiryEmailText(inquiry, referenceId),
              }),
            catch: (cause) =>
              new InquiryDeliveryError({
                message: "Unable to send inquiry notification email.",
                cause,
              }),
          });
        }

        if (hasWebhook && webhookUrl) {
          const response = yield* Effect.tryPromise({
            try: () =>
              fetchImpl(webhookUrl, {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                },
                body: JSON.stringify({
                  content: `New inquiry **${referenceId}** from **${inquiry.name}** (${inquiry.email}) — Plan: \`${inquiry.plan}\`, Level: \`${inquiry.level}\``,
                  referenceId,
                  inquiry: {
                    name: inquiry.name,
                    email: inquiry.email,
                    plan: inquiry.plan,
                    level: inquiry.level,
                    message: inquiry.message,
                  },
                }),
              }),
            catch: (cause) =>
              new InquiryDeliveryError({
                message: "Unable to deliver inquiry webhook notification.",
                cause,
              }),
          });

          if (!response.ok) {
            return yield* new InquiryDeliveryError({
              message: "Webhook delivery endpoint returned an error.",
              cause: `HTTP ${response.status}`,
            });
          }
        }
      }),
  });
}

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

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface RateLimiter {
  readonly check: (key: string) => RateLimitResult;
}

export function createSlidingWindowRateLimiter(options?: {
  readonly maxRequests?: number;
  readonly windowMs?: number;
  readonly now?: () => number;
}): RateLimiter {
  const maxRequests = options?.maxRequests ?? 5;
  const windowMs = options?.windowMs ?? 15 * 60 * 1000;
  const now = options?.now ?? (() => Date.now());
  const hits = new Map<string, number[]>();

  return {
    check(key: string): RateLimitResult {
      const currentTime = now();
      const cutoff = currentTime - windowMs;
      const existing = hits.get(key)?.filter((ts) => ts > cutoff) ?? [];

      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? currentTime;
        const retryAfterMs = Math.max(1000, windowMs - (currentTime - oldest));
        hits.set(key, existing);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      existing.push(currentTime);
      hits.set(key, existing);

      if (hits.size > 1000) {
        for (const [entryKey, timestamps] of hits) {
          if (timestamps.every((ts) => ts <= cutoff)) {
            hits.delete(entryKey);
          }
        }
      }

      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

const defaultRateLimiter = createSlidingWindowRateLimiter();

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

    const hasCompanyFax =
      inquiry.company_fax !== undefined && inquiry.company_fax.trim().length > 0;
    const hasLegacyWebsite = inquiry.website !== undefined && inquiry.website.trim().length > 0;

    if (hasCompanyFax || hasLegacyWebsite) {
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

function jsonResponse(body: unknown, status: number, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");

  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

function extractClientKey(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return "anonymous";
}

async function verifyTurnstileToken(
  secretKey: string,
  token: string | undefined,
  clientIp: string,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    return false;
  }

  const body = new URLSearchParams({
    secret: secretKey,
    response: trimmedToken,
  });
  if (clientIp !== "anonymous") {
    body.set("remoteip", clientIp);
  }

  try {
    const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (!response.ok) {
      return false;
    }
    const rawResult: unknown = await response.json();
    return (
      typeof rawResult === "object" &&
      rawResult !== null &&
      Reflect.get(rawResult, "success") === true
    );
  } catch {
    return false;
  }
}

export interface HandleInquiryOptions {
  readonly layer?: Layer.Layer<InquiryNotifier>;
  readonly env?: InquiryRuntimeEnv;
  readonly rateLimiter?: RateLimiter | false;
  readonly fetchImpl?: typeof fetch;
}

function isLayerArg(
  value: Layer.Layer<InquiryNotifier> | HandleInquiryOptions | undefined,
): value is Layer.Layer<InquiryNotifier> {
  return Layer.isLayer(value);
}

export async function handleInquiryRequest(
  request: Request,
  layerOrOptions?: Layer.Layer<InquiryNotifier> | HandleInquiryOptions,
): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") {
    return jsonResponse(
      {
        ok: false,
        error: "method_not_allowed",
        message: "Only POST requests are supported.",
      },
      405,
      { allow: "POST" },
    );
  }

  const options: HandleInquiryOptions = isLayerArg(layerOrOptions)
    ? { layer: layerOrOptions }
    : (layerOrOptions ?? {});

  const fetchImpl = options.fetchImpl ?? fetch;
  const env = options.env ?? {};
  const limiter = options.rateLimiter ?? defaultRateLimiter;
  const clientKey = extractClientKey(request);

  if (limiter !== false) {
    const limitResult = limiter.check(clientKey);
    if (!limitResult.allowed) {
      return jsonResponse(
        {
          ok: false,
          error: "rate_limited",
          message: "Too many inquiry attempts. Please wait a few minutes and try again.",
        },
        429,
        { "retry-after": String(limitResult.retryAfterSeconds) },
      );
    }
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > INQUIRY_LIMITS.maxBodyBytes) {
      return jsonResponse(
        {
          ok: false,
          error: "payload_too_large",
          message: "Inquiry payload is too large.",
        },
        413,
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "validation_error",
        message: "Unable to read request body.",
      },
      400,
    );
  }

  if (new TextEncoder().encode(rawBody).byteLength > INQUIRY_LIMITS.maxBodyBytes) {
    return jsonResponse(
      {
        ok: false,
        error: "payload_too_large",
        message: "Inquiry payload is too large.",
      },
      413,
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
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

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return jsonResponse(
      {
        ok: false,
        error: "validation_error",
        message: "Request body must be a JSON object.",
      },
      400,
    );
  }

  const turnstileSecret = env.TURNSTILE_SECRET_KEY?.trim();
  if (turnstileSecret) {
    const token = (payload as { turnstileToken?: unknown }).turnstileToken;
    const verified = await verifyTurnstileToken(
      turnstileSecret,
      typeof token === "string" ? token : undefined,
      clientKey,
      fetchImpl,
    );
    if (!verified) {
      return jsonResponse(
        {
          ok: false,
          error: "spam_rejected",
          message: "Verification check failed. Please try again.",
        },
        400,
      );
    }
  }

  const layer = options.layer ?? createInquiryNotifierLayer(env, fetchImpl);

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
      InquiryUnconfiguredError: (error) =>
        Effect.succeed(
          jsonResponse(
            {
              ok: false,
              error: "delivery_unconfigured",
              message: error.message,
            },
            503,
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
