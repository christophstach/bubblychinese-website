import { Effect, Exit, Layer } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  ALL_COURSES,
  APP_SHOWCASE,
  BOOKING_STEPS,
  CUSTOMIZED_COURSES,
  FAQS,
  GENERAL_COURSES,
  HOME_FAQS,
  INES_PROFILE,
  INTERACTIVE_SENTENCES,
  PRICING_FAQS,
  PRICING_TIERS,
  SITE_META,
  TESTIMONIALS,
} from "../src/data/content";
import {
  ConsoleInquiryNotifierLive,
  createSlidingWindowRateLimiter,
  handleInquiryRequest,
  InquiryDeliveryError,
  InquiryNotifier,
  parseInquirySenderAddress,
  submitInquiry,
  type CloudflareEmailSendMessage,
  type CloudflareSendEmailBinding,
  type InquiryInput,
} from "../src/server/inquiry";

function createTestNotifierLayer(recorded: Array<{ inquiry: InquiryInput; referenceId: string }>) {
  return Layer.succeed(InquiryNotifier, {
    notify: (inquiry, referenceId) =>
      Effect.sync(() => {
        recorded.push({ inquiry, referenceId });
      }),
  });
}

async function readJsonObject(response: Response): Promise<Record<string, unknown>> {
  const parsed: unknown = await response.json();
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Expected JSON object response");
  }
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(parsed)) {
    const val: unknown = Reflect.get(parsed, key);
    result[key] = val;
  }
  return result;
}

function makeRateLimitRequest(): Request {
  return new Request("https://bubblychinese.academy/api/inquiry", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.10",
    },
    body: JSON.stringify({
      name: "Rate Test",
      email: "rate@example.com",
      plan: "consultation",
      level: "beginner",
      message: "Testing inquiry rate limit enforcement cleanly.",
    }),
  });
}

describe("inquiry service (Effect v4)", () => {
  it("submits a valid inquiry and invokes the notifier", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const result = await Effect.runPromise(
      submitInquiry({
        name: "  Alex Chen  ",
        email: "  alex@example.com ",
        plan: "pack-10",
        level: "beginner",
        message: "  I'm visiting Taipei this fall and want to practice everyday Mandarin.  ",
      }).pipe(Effect.provide(createTestNotifierLayer(recorded))),
    );

    expect(result.ok).toBe(true);
    expect(result.referenceId).toMatch(/^BC-[A-Z0-9]{8}$/u);
    expect(Date.parse(result.receivedAt)).not.toBeNaN();
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.inquiry.name).toBe("Alex Chen");
    expect(recorded[0]?.inquiry.email).toBe("alex@example.com");
    expect(recorded[0]?.inquiry.plan).toBe("pack-10");
    expect(recorded[0]?.referenceId).toBe(result.referenceId);
  });

  it("rejects missing, invalid, or newline-injected fields with InquiryValidationError", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const exit = await Effect.runPromiseExit(
      submitInquiry({
        name: "Alex\r\nBcc: evil@example.com",
        email: "not-an-email",
        plan: "unknown-plan",
        level: "beginner",
        message: "too short",
      }).pipe(Effect.provide(createTestNotifierLayer(recorded))),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      const serialized = JSON.stringify(exit.cause);
      expect(serialized).toContain("InquiryValidationError");
    }
    expect(recorded).toHaveLength(0);
  });

  it("rejects company_fax and legacy website honeypot submissions with InquirySpamError", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];

    const exits = await Promise.all(
      [{ company_fax: "+1-555-0199" }, { website: "https://spam.example" }].map((honeypotPayload) =>
        Effect.runPromiseExit(
          submitInquiry({
            name: "Spam Bot",
            email: "bot@spam.example",
            plan: "consultation",
            level: "complete-beginner",
            message: "Buy cheap clicks now at my spam website.",
            ...honeypotPayload,
          }).pipe(Effect.provide(createTestNotifierLayer(recorded))),
        ),
      ),
    );

    for (const exit of exits) {
      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        const serialized = JSON.stringify(exit.cause);
        expect(serialized).toContain("InquirySpamError");
      }
    }

    expect(recorded).toHaveLength(0);
  });

  it("handles POST requests via handleInquiryRequest", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const request = new Request("https://bubblychinese.academy/api/inquiry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maya Lin",
        email: "maya@example.com",
        plan: "consultation",
        level: "intermediate",
        message: "Looking forward to chatting about Business Chinese lessons.",
      }),
    });

    const response = await handleInquiryRequest(request, {
      layer: createTestNotifierLayer(recorded),
      rateLimiter: false,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await readJsonObject(response);
    expect(body.ok).toBe(true);
    expect(body.referenceId).toMatch(/^BC-/u);
    expect(recorded).toHaveLength(1);
  });

  it("delivers inquiries via Cloudflare Email Service send_email binding with escaped HTML and replyTo", async () => {
    const sendMock = vi
      .fn<(message: CloudflareEmailSendMessage) => Promise<unknown>>()
      .mockResolvedValue({ messageId: "cf_msg_123" });
    const emailBinding: CloudflareSendEmailBinding = {
      send: sendMock,
    };

    const request = new Request("https://bubblychinese.academy/api/inquiry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Alex <script>alert(1)</script>",
        email: "alex@example.com",
        plan: "pack-10",
        level: "beginner",
        message: "Excited to learn Chinese <b>soon</b>!",
      }),
    });

    const response = await handleInquiryRequest(request, {
      env: {
        INQUIRY_EMAIL: emailBinding,
        INQUIRY_TO_EMAIL: "ines@example.com",
        INQUIRY_FROM_EMAIL: "Bubbly Chinese <hello@bubblychinese.academy>",
      },
      rateLimiter: false,
    });

    expect(response.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const sent = sendMock.mock.calls[0]?.[0];
    expect(sent?.from).toEqual({
      name: "Bubbly Chinese",
      email: "hello@bubblychinese.academy",
    });
    expect(sent?.to).toBe("ines@example.com");
    expect(sent?.replyTo).toEqual({
      name: "Alex <script>alert(1)</script>",
      email: "alex@example.com",
    });
    expect(sent?.text).toContain("BC-");
    expect(sent?.text).toContain("Excited to learn Chinese <b>soon</b>!");
    expect(sent?.html).not.toContain("<script>");
    expect(sent?.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    expect(parseInquirySenderAddress()).toEqual({
      name: "Bubbly Chinese",
      email: "noreply@bubblychinese.academy",
    });
    expect(parseInquirySenderAddress("hello@bubblychinese.academy")).toEqual({
      name: "Bubbly Chinese",
      email: "hello@bubblychinese.academy",
    });
  });

  it("returns 500 delivery_error when Cloudflare Email Service send() rejects", async () => {
    const emailBinding: CloudflareSendEmailBinding = {
      send: vi.fn().mockRejectedValue(new Error("Destination not verified")),
    };

    const request = new Request("https://bubblychinese.academy/api/inquiry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Sam Rivera",
        email: "sam@example.com",
        plan: "trial",
        level: "beginner",
        message: "Would love to book a 50-minute trial lesson next week.",
      }),
    });

    const response = await handleInquiryRequest(request, {
      env: {
        INQUIRY_EMAIL: emailBinding,
        INQUIRY_TO_EMAIL: "ines@example.com",
      },
      rateLimiter: false,
    });

    expect(response.status).toBe(500);
    const body = await readJsonObject(response);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("delivery_error");
  });

  it("delivers inquiries via webhook when INQUIRY_WEBHOOK_URL is configured", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("ok", { status: 200 }));

    const request = new Request("https://bubblychinese.academy/api/inquiry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Sam Rivera",
        email: "sam@example.com",
        plan: "trial",
        level: "beginner",
        message: "Would love to book a 50-minute trial lesson next week.",
      }),
    });

    const response = await handleInquiryRequest(request, {
      env: {
        INQUIRY_WEBHOOK_URL: "https://hooks.example.test/inquiry",
      },
      rateLimiter: false,
      fetchImpl: fetchMock,
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://hooks.example.test/inquiry");
  });

  it("returns 503 delivery_unconfigured when no delivery provider is configured", async () => {
    const request = new Request("https://bubblychinese.academy/api/inquiry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Jordan Wu",
        email: "jordan@example.com",
        plan: "consultation",
        level: "complete-beginner",
        message: "Starting from zero and preparing for a trip to Taipei.",
      }),
    });

    const response = await handleInquiryRequest(request, {
      env: {},
      rateLimiter: false,
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await readJsonObject(response);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("delivery_unconfigured");
  });

  it("returns 405 with Allow: POST, 400 for invalid JSON/honeypot, and 413 for oversized payloads", async () => {
    const getResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.academy/api/inquiry", { method: "GET" }),
      { layer: ConsoleInquiryNotifierLive, rateLimiter: false },
    );
    expect(getResponse.status).toBe(405);
    expect(getResponse.headers.get("allow")).toBe("POST");
    expect(getResponse.headers.get("cache-control")).toBe("no-store");

    const badJsonResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.academy/api/inquiry", {
        method: "POST",
        body: "{bad json",
      }),
      { layer: ConsoleInquiryNotifierLive, rateLimiter: false },
    );
    expect(badJsonResponse.status).toBe(400);

    const spamResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.academy/api/inquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Bot User",
          email: "bot@example.com",
          plan: "trial",
          level: "beginner",
          message: "Automated message with honeypot filled.",
          company_fax: "12345",
        }),
      }),
      { layer: ConsoleInquiryNotifierLive, rateLimiter: false },
    );
    expect(spamResponse.status).toBe(400);
    const spamBody = await readJsonObject(spamResponse);
    expect(spamBody.error).toBe("spam_rejected");

    const largeResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.academy/api/inquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Large Payload",
          email: "large@example.com",
          plan: "trial",
          level: "beginner",
          message: "x".repeat(20_000),
        }),
      }),
      { layer: ConsoleInquiryNotifierLive, rateLimiter: false },
    );
    expect(largeResponse.status).toBe(413);
  });

  it("enforces sliding-window rate limits with 429 and Retry-After", async () => {
    let now = 1_000_000;
    const limiter = createSlidingWindowRateLimiter({
      maxRequests: 2,
      windowMs: 60_000,
      now: () => now,
    });

    const r1 = await handleInquiryRequest(makeRateLimitRequest(), {
      layer: ConsoleInquiryNotifierLive,
      rateLimiter: limiter,
    });
    const r2 = await handleInquiryRequest(makeRateLimitRequest(), {
      layer: ConsoleInquiryNotifierLive,
      rateLimiter: limiter,
    });
    const r3 = await handleInquiryRequest(makeRateLimitRequest(), {
      layer: ConsoleInquiryNotifierLive,
      rateLimiter: limiter,
    });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get("retry-after"))).toBeGreaterThan(0);

    now += 61_000;
    const r4 = await handleInquiryRequest(makeRateLimitRequest(), {
      layer: ConsoleInquiryNotifierLive,
      rateLimiter: limiter,
    });
    expect(r4.status).toBe(200);
  });

  it("returns 500 when the notifier fails with InquiryDeliveryError", async () => {
    const failingLayer = Layer.succeed(InquiryNotifier, {
      notify: () =>
        Effect.fail(
          new InquiryDeliveryError({
            message: "SMTP provider unavailable",
          }),
        ),
    });

    const response = await handleInquiryRequest(
      new Request("https://bubblychinese.academy/api/inquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Sam Rivera",
          email: "sam@example.com",
          plan: "pack-6",
          level: "advanced",
          message: "Interested in topical discussions and public speaking practice.",
        }),
      }),
      { layer: failingLayer, rateLimiter: false },
    );

    expect(response.status).toBe(500);
    const body = await readJsonObject(response);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("delivery_error");
  });
});

describe("migrated Bubbly Chinese content invariants", () => {
  it("has complete site metadata and Ines profile details", () => {
    expect(SITE_META.name).toBe("Bubbly Chinese");
    expect(SITE_META.defaultAppUrl).toBe("https://app.bubblychinese.academy");
    expect(SITE_META.instagramHandle).toBe("@bubbly.chinese");
    expect(SITE_META.youtubeHandle).toBe("@bubblychinese");
    expect(INES_PROFILE.origin).toBe("Taiwan");
    expect(INES_PROFILE.milestones).toHaveLength(3);
    expect(INES_PROFILE.expectations).toHaveLength(3);
    expect(INES_PROFILE.funFacts).toHaveLength(5);
  });

  it("has expected course, pricing, booking, testimonial, and FAQ counts", () => {
    expect(GENERAL_COURSES).toHaveLength(3);
    expect(CUSTOMIZED_COURSES).toHaveLength(2);
    expect(PRICING_TIERS).toHaveLength(5);
    expect(BOOKING_STEPS).toHaveLength(3);
    expect(TESTIMONIALS).toHaveLength(4);
    expect(FAQS).toHaveLength(6);
    expect(APP_SHOWCASE.headline).toBe("Read it. Hear it. Learn it. Play it.");
    expect(APP_SHOWCASE.features).toHaveLength(6);
  });

  it("splits FAQS cleanly between home and pricing pages and provides course level summaries", () => {
    expect(HOME_FAQS).toHaveLength(3);
    expect(PRICING_FAQS).toHaveLength(3);

    const homeIds = HOME_FAQS.map((faq) => faq.id);
    const pricingIds = PRICING_FAQS.map((faq) => faq.id);
    expect(new Set([...homeIds, ...pricingIds])).toEqual(new Set(FAQS.map((faq) => faq.id)));
    expect(homeIds.some((id) => pricingIds.includes(id))).toBe(false);

    for (const course of ALL_COURSES) {
      expect(course.levelSummary.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps pricing tier totals and highlighted tier consistent", () => {
    const highlighted = PRICING_TIERS.filter((tier) => tier.highlighted);
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]?.id).toBe("pack-10");

    const pack6 = PRICING_TIERS.find((tier) => tier.id === "pack-6");
    const pack10 = PRICING_TIERS.find((tier) => tier.id === "pack-10");
    const pack24 = PRICING_TIERS.find((tier) => tier.id === "pack-24");
    expect(pack6?.totalUsd).toBe(38 * 6);
    expect(pack10?.totalUsd).toBe(35 * 10);
    expect(pack24?.totalUsd).toBe(30 * 24);
  });

  it("provides 3 interactive sentences with valid Traditional and Simplified tokens and examples", () => {
    expect(INTERACTIVE_SENTENCES).toHaveLength(3);
    for (const sentence of INTERACTIVE_SENTENCES) {
      expect(sentence.tokens.length).toBeGreaterThanOrEqual(3);
      for (const token of sentence.tokens) {
        expect(sentence.traditional).toContain(token.traditional);
        expect(sentence.simplified).toContain(token.simplified);
        expect(token.pinyin.length).toBeGreaterThan(0);
        expect(token.meaning.length).toBeGreaterThan(0);
        expect(token.exampleTraditional.length).toBeGreaterThan(0);
        expect(token.exampleSimplified.length).toBeGreaterThan(0);
        expect(token.exampleTranslation.length).toBeGreaterThan(0);
        expect(token.exampleSimplified).toContain(token.simplified);
        expect(token.exampleTraditional).toContain(token.traditional);
      }
    }
  });
});
