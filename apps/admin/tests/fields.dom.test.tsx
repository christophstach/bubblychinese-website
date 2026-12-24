import { TextField } from "@bubblychinese/portal-ui";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";

test("a message that goes leaves what was typed", () => {
  const [error, setError] = createSignal<string | undefined>("Write a short reason.");
  render(() => (
    <TextField name="reason" label="Reason" autocomplete="off" value="At first" error={error()} />
  ));
  const field = screen.getByLabelText("Reason");
  expect(field).toHaveValue("At first");
  fireEvent.input(field, { target: { value: "Ill" } });
  setError(undefined);
  flush();
  expect(field).toHaveValue("Ill");
});
