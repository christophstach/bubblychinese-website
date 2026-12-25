import { STEP_MS, type Range } from "@bubblychinese/contracts/booking";
import { createMemo, For, Show } from "solid-js";
import { clockAt, minuteAt } from "../time";
import type { TimeChoice } from "./TimePicker";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// More would run into each other on a phone.
const MOST_TICKS = 5;
// How far the arrow keys go through the free starts.
const KEYS = new Map([
  ["ArrowLeft", -1],
  ["ArrowDown", -1],
  ["ArrowRight", 1],
  ["ArrowUp", 1],
  ["PageDown", -6],
  ["PageUp", 6],
]);

interface TimelineProps {
  id: string;
  choice: TimeChoice;
  // The free starts of the open day, and the stretches they form.
  starts: readonly number[];
  runs: readonly Range[];
}
// One day from its first to its last free hour. The lesson can be placed on every free start.
export function Timeline(props: TimelineProps) {
  const timezone = () => props.choice.timezone();
  const start = () => props.choice.start();
  const length = () => props.choice.minutes * MINUTE_MS;
  // Whole hours, so that the marks below fit.
  const span = createMemo((): Range => {
    const [first, last] = [props.runs[0]?.from ?? 0, (props.runs.at(-1)?.to ?? 0) + length()];
    const from = first - minuteAt(first, timezone()) * MINUTE_MS;
    return { from, to: from + Math.ceil((last - from) / HOUR_MS) * HOUR_MS };
  });
  const size = () => span().to - span().from;
  const share = (time: number) => (time / size()) * 100 + "%";
  const place = ({ from, to }: Range) => ({
    left: share(from - span().from),
    width: share(to - from),
  });
  const ticks = createMemo(() => {
    const hours = size() / HOUR_MS;
    const step = Math.ceil(hours / MOST_TICKS);
    return Array.from(
      { length: Math.ceil(hours / step) },
      (_, tick) => span().from + tick * step * HOUR_MS,
    );
  });
  const nearest = (time: number) =>
    props.starts.reduce((best, next) =>
      Math.abs(next - time) < Math.abs(best - time) ? next : best,
    );
  const choose = (next: number | undefined) => {
    if (next !== undefined && next !== start()) props.choice.chooseStart(next);
  };
  const go = (steps: number) => {
    const chosen = start();
    const index = chosen === undefined ? 0 : props.starts.indexOf(chosen) + steps;
    choose(props.starts[Math.min(Math.max(index, 0), props.starts.length - 1)]);
  };
  // The next start in the same free stretch.
  const beside = (steps: number) => {
    const chosen = start() ?? 0;
    const run = props.runs.find(({ from, to }) => chosen >= from && chosen <= to);
    const next = props.starts[props.starts.indexOf(chosen) + steps];
    return run && next !== undefined && next >= run.from && next <= run.to ? next : undefined;
  };
  const StepButton = (button: { id: string; steps: number; text: string; label: string }) => (
    <button
      id={props.id + button.id}
      type="button"
      class="bc-timeline__step"
      aria-label={button.label}
      // It keeps the focus at the end of a free stretch.
      aria-disabled={beside(button.steps) === undefined ? "true" : undefined}
      onClick={() => {
        choose(beside(button.steps));
      }}
    >
      {button.text}
    </button>
  );
  return (
    <div class="bc-timeline">
      <div class="bc-timeline__track">
        <For each={props.runs}>
          {(run) => (
            <span
              class="bc-timeline__free"
              style={place({ from: run.from, to: run.to + length() })}
            />
          )}
        </For>
        <Show when={start()}>
          {(from) => (
            <span
              class="bc-timeline__lesson"
              style={place({ from: from(), to: from() + length() })}
            />
          )}
        </Show>
        {/* Lies invisibly over the track and brings pressing, dragging and the keyboard. */}
        <input
          id={props.id + "-timeline"}
          type="range"
          aria-label="Start time"
          aria-valuetext={
            start() === undefined ? "No time chosen" : clockAt(start() ?? 0, timezone())
          }
          min={span().from}
          max={span().to - length()}
          step={STEP_MS}
          value={start() ?? span().from}
          style={{ "--lesson": share(length()) }}
          onInput={(event) => {
            choose(nearest(event.currentTarget.valueAsNumber));
          }}
          onChange={(event) => {
            // Where it was let go may not be free.
            event.currentTarget.value = String(start() ?? span().from);
          }}
          onKeyDown={(event) => {
            const steps = KEYS.get(event.key);
            if (steps === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            go(steps);
          }}
        />
      </div>
      <div class="bc-timeline__ticks" aria-hidden="true">
        <For each={ticks()}>
          {(tick) => (
            <span style={{ left: share(tick - span().from) }}>
              {clockAt(tick, timezone()).slice(0, 5)}
            </span>
          )}
        </For>
      </div>
      <p class="bc-timeline__key" aria-hidden="true">
        <span class="bc-timeline__key-free">Free</span>
        <span class="bc-timeline__key-taken">Not available</span>
      </p>
      <Show
        when={start()}
        fallback={<p class="bc-field__hint">Press or drag in a free part to choose a time.</p>}
      >
        {(chosen) => (
          <div class="bc-timeline__steps">
            <StepButton id="-earlier" steps={-1} text="− 5 min" label="− 5 min, earlier" />
            <output>{clockAt(chosen(), timezone())}</output>
            <StepButton id="-later" steps={1} text="+ 5 min" label="+ 5 min, later" />
          </div>
        )}
      </Show>
    </div>
  );
}
