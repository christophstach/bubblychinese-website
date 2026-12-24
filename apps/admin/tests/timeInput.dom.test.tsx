import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { expect, test, vi } from "vitest";
import { TimeInput } from "../src/components/TimeInput";

test("a field is never written to while it is typed in", () => {
  const [value, setValue] = createSignal("2027-01-31");
  render(() => (
    <TimeInput
      id="day"
      label="Date"
      type="date"
      value={value()}
      onInput={(next) => {
        setValue(next);
      }}
    />
  ));
  const field = screen.getByLabelText("Date");
  expect(field).toHaveValue("2027-01-31");
  // Between two keys the date can be impossible. The browser then reports it as empty, and
  // writing that back would clear the parts that are still there.
  const written = vi.fn<(text: string) => void>();
  Object.defineProperty(field, "value", { configurable: true, get: () => "", set: written });
  fireEvent.input(field);
  flush();
  expect(value()).toBe("");
  expect(written).not.toHaveBeenCalled();
});
