import { Effect, Exit, Layer } from "effect";
import { describe, expect, it } from "vitest";
import {
  APP_SHOWCASE,
  BOOKING_STEPS,
  CUSTOMIZED_COURSES,
  FAQS,
  GENERAL_COURSES,
  INES_PROFILE,
  INTERACTIVE_SENTENCES,
  PRICING_TIERS,
  SITE_META,
  TESTIMONIALS,
} from "../src/data/content";
import {
  ConsoleInquiryNotifierLive,
  handleInquiryRequest,
  InquiryDeliveryError,
  InquiryNotifier,
  submitInquiry,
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
    expect(result.referenceId).toMatch(/^BC-[A-Z0-9]{8}$/);
    expect(Date.parse(result.receivedAt)).not.toBeNaN();
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.inquiry.name).toBe("Alex Chen");
    expect(recorded[0]?.inquiry.email).toBe("alex@example.com");
    expect(recorded[0]?.inquiry.plan).toBe("pack-10");
    expect(recorded[0]?.referenceId).toBe(result.referenceId);
  });

  it("rejects missing or invalid fields with InquiryValidationError", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const exit = await Effect.runPromiseExit(
      submitInquiry({
        name: "A",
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

  it("rejects honeypot submissions with InquirySpamError without notifying", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const exit = await Effect.runPromiseExit(
      submitInquiry({
        name: "Spam Bot",
        email: "bot@spam.example",
        plan: "consultation",
        level: "complete-beginner",
        message: "Buy cheap clicks now at my spam website.",
        website: "https://spam.example",
      }).pipe(Effect.provide(createTestNotifierLayer(recorded))),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      const serialized = JSON.stringify(exit.cause);
      expect(serialized).toContain("InquirySpamError");
    }
    expect(recorded).toHaveLength(0);
  });

  it("handles POST requests via handleInquiryRequest", async () => {
    const recorded: Array<{ inquiry: InquiryInput; referenceId: string }> = [];
    const request = new Request("https://bubblychinese.com/api/inquiry", {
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

    const response = await handleInquiryRequest(request, createTestNotifierLayer(recorded));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; referenceId: string };
    expect(body.ok).toBe(true);
    expect(body.referenceId).toMatch(/^BC-/);
    expect(recorded).toHaveLength(1);
  });

  it("returns 400 for honeypot or invalid JSON and 405 for GET requests", async () => {
    const getResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.com/api/inquiry", { method: "GET" }),
      ConsoleInquiryNotifierLive,
    );
    expect(getResponse.status).toBe(405);

    const badJsonResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.com/api/inquiry", {
        method: "POST",
        body: "{bad json",
      }),
      ConsoleInquiryNotifierLive,
    );
    expect(badJsonResponse.status).toBe(400);

    const spamResponse = await handleInquiryRequest(
      new Request("https://bubblychinese.com/api/inquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Bot User",
          email: "bot@example.com",
          plan: "trial",
          level: "beginner",
          message: "Automated message with honeypot filled.",
          website: "http://example.com",
        }),
      }),
      ConsoleInquiryNotifierLive,
    );
    expect(spamResponse.status).toBe(400);
    const spamBody = (await spamResponse.json()) as { error: string };
    expect(spamBody.error).toBe("spam_rejected");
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
      new Request("https://bubblychinese.com/api/inquiry", {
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
      failingLayer,
    );

    expect(response.status).toBe(500);
    const body = (await response.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe("delivery_error");
  });
});

describe("migrated Bubbly Chinese content invariants", () => {
  it("has complete site metadata and Ines profile details", () => {
    expect(SITE_META.name).toBe("Bubbly Chinese");
    expect(SITE_META.defaultAppUrl).toBe("https://bubblychinese.academy");
    expect(SITE_META.instagramHandle).toBe("@bubbly.chinese");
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

  it("provides 3 interactive sentences with valid Traditional and Simplified tokens", () => {
    expect(INTERACTIVE_SENTENCES).toHaveLength(3);
    for (const sentence of INTERACTIVE_SENTENCES) {
      expect(sentence.tokens.length).toBeGreaterThanOrEqual(3);
      for (const token of sentence.tokens) {
        expect(sentence.traditional).toContain(token.traditional);
        expect(sentence.simplified).toContain(token.simplified);
        expect(token.pinyin.length).toBeGreaterThan(0);
        expect(token.meaning.length).toBeGreaterThan(0);
        expect(token.example.length).toBeGreaterThan(0);
      }
    }
  });
});
