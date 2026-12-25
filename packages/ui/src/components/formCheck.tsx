import type { FormCheck } from "@bubblychinese/contracts";
import { MIN_FILL_MS } from "@bubblychinese/contracts/constants";
import { createUniqueId, onSettled } from "solid-js";

// A neutral name that browsers and password managers do not autofill.
export const FORM_CHECK_FIELD = "bc_ref";

export function FormCheckField(props: { id?: string }) {
  const unique = createUniqueId();
  const id = () => props.id ?? unique;
  return (
    <div class="bc-honeypot" aria-hidden="true">
      <label for={id()}>Leave this empty</label>
      <input
        id={id()}
        name={FORM_CHECK_FIELD}
        type="text"
        tabindex={-1}
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
      />
    </div>
  );
}

// Measures monotonic fill time from when the form is ready and waits out any remaining minimum.
export function createFormCheck() {
  let startedAt: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelWait: ((ready: boolean) => void) | undefined;

  const stop = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    const finish = cancelWait;
    cancelWait = undefined;
    finish?.(false);
  };

  onSettled(() => {
    startedAt = performance.now();
    return stop;
  });

  const pause = (ms: number) =>
    new Promise<boolean>((resolve) => {
      cancelWait = resolve;
      timer = setTimeout(() => {
        timer = undefined;
        cancelWait = undefined;
        resolve(true);
      }, ms);
    });

  const waitUntilReady = async (website: string, start: number): Promise<FormCheck | undefined> => {
    const elapsed = Math.max(0, performance.now() - start);
    if (elapsed >= MIN_FILL_MS) return { website, filledMs: Math.floor(elapsed) };
    const ready = await pause(Math.ceil(MIN_FILL_MS - elapsed));
    return ready ? waitUntilReady(website, start) : undefined;
  };

  return (field: (name: string) => string): Promise<FormCheck | undefined> => {
    const website = field(FORM_CHECK_FIELD);
    const start = startedAt ?? performance.now();
    startedAt = start;
    stop();
    return waitUntilReady(website, start);
  };
}
