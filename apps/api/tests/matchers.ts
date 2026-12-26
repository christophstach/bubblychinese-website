import { expect } from "vitest";

// Vitest types its own matchers as `any`, which would switch off the checks around them.
export const anyText = (): unknown => expect.any(String);
export const textWith = (part: string): unknown => expect.stringContaining(part);
export const textLike = (pattern: RegExp): unknown => expect.stringMatching(pattern);
export const objectWith = (part: object): unknown => expect.objectContaining(part);
