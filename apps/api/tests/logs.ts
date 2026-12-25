import { Schema } from "effect";
import { onTestFinished, vi } from "vitest";

const Entry = Schema.fromJsonString(
  Schema.Struct({
    level: Schema.String,
    message: Schema.Unknown,
    annotations: Schema.Record(Schema.String, Schema.Unknown),
  }),
);
const decodeEntry = Schema.decodeUnknownSync(Entry);
const METHODS = ["debug", "error", "info", "log", "warn"] as const;

// Collects what the Worker writes to its log. An entry that isn't from the logger fails the test.
export function captureLogs() {
  const lines: { method: (typeof METHODS)[number]; line: unknown }[] = [];
  const spies = METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push({ method, line });
    }),
  );
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
  });
  const entries = () =>
    lines.map(({ method, line }) => {
      const { level, message, annotations } = decodeEntry(line);
      return Object.assign({ method, level, message }, annotations);
    });
  return {
    entries,
    operations: () => entries().map((entry) => ("operation" in entry ? entry.operation : null)),
    // Everything, to look for what must not be there.
    written: () => lines.map(({ line }) => String(line)).join("\n"),
  };
}
