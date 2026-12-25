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
  const spies = METHODS.map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
  });
  const calls = () => spies.flatMap((spy) => spy.mock.calls);
  const entries = () =>
    calls().map(([line]) => {
      const { level, message, annotations } = decodeEntry(line);
      return Object.assign({ level, message }, annotations);
    });
  return {
    entries,
    operations: () => entries().map((entry) => ("operation" in entry ? entry.operation : null)),
    // Everything, to look for what must not be there.
    written: () => calls().map(String).join("\n"),
  };
}
