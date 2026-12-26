import { MIN_FILL_MS } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { Failure } from "../src/failure";
import { checkForm } from "../src/formCheck";

function validationFailure(run: () => void): void {
  try {
    run();
    expect.unreachable("Expected checkForm to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(Failure);
    if (error instanceof Failure) expect(error.tag).toBe("Validation");
  }
}

test("minimum fill time is 2000 ms", () => {
  expect(MIN_FILL_MS).toBe(2000);
});

test("empty honeypot passes at and above the minimum fill time", () => {
  expect(() => {
    checkForm({ website: "", filledMs: MIN_FILL_MS });
  }).not.toThrow();
  expect(() => {
    checkForm({ website: "", filledMs: MIN_FILL_MS + 1 });
  }).not.toThrow();
});

test.each([
  MIN_FILL_MS - 1,
  MIN_FILL_MS - 0.1,
  0,
  -1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
])("fill time %s is refused", (filledMs) => {
  validationFailure(() => {
    checkForm({ website: "", filledMs });
  });
});

test.each(["https://spam.example", "bot", " "])(
  "filled honeypot %j is refused even above the minimum fill time",
  (website) => {
    validationFailure(() => {
      checkForm({ website, filledMs: MIN_FILL_MS + 5000 });
    });
  },
);
