export const INQUIRY_PLANS = ["consultation", "trial", "pack-6", "pack-10", "pack-24"] as const;

export const INQUIRY_LEVELS = [
  "complete-beginner",
  "beginner",
  "intermediate",
  "advanced",
] as const;

export type InquiryPlan = (typeof INQUIRY_PLANS)[number];
export type InquiryLevel = (typeof INQUIRY_LEVELS)[number];

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export const INQUIRY_LIMITS = {
  nameMin: 2,
  nameMax: 100,
  emailMax: 254,
  messageMin: 10,
  messageMax: 2000,
  maxBodyBytes: 16_384,
} as const;

export function isInquiryPlan(value: unknown): value is InquiryPlan {
  return typeof value === "string" && (INQUIRY_PLANS as readonly string[]).includes(value);
}

export function isInquiryLevel(value: unknown): value is InquiryLevel {
  return typeof value === "string" && (INQUIRY_LEVELS as readonly string[]).includes(value);
}
