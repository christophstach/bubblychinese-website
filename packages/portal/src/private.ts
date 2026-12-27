import { createSignal, onSettled } from "solid-js";
import type { Result } from "./client";
import { goToLogin } from "./session";

export type PrivateState<T> =
  | { status: "loading" | "signed-out" | "failed" }
  | { status: "ready"; value: T };

// Holds private data in memory only, and only while access is confirmed.
export function createPrivate<T>(load: (signal: AbortSignal) => Promise<Result<T>>) {
  const [state, setState] = createSignal<PrivateState<T>>({ status: "loading" });
  let running: AbortController | undefined;
  let newest: Promise<boolean> | undefined;

  const ask = async (keeps: boolean): Promise<boolean> => {
    running?.abort();
    const request = new AbortController();
    running = request;
    const result = await load(request.signal);
    // A newer request replaced this one and answers for both, or there is nothing left to answer.
    if (request.signal.aborted) return running !== request && newest !== undefined && newest;
    if (result.ok) {
      setState({ status: "ready", value: result.value });
      return true;
    }
    const ended = result.failure === "Unauthenticated" || result.failure === "Forbidden";
    // Reads what is shown now, so a first answer that is still missing counts as failed.
    if (keeps && !ended && state().status === "ready") return false;
    setState({ status: ended ? "signed-out" : "failed" });
    if (ended) goToLogin();
    return false;
  };
  // Whether an answer arrived.
  const read = (keeps: boolean): Promise<boolean> => {
    newest = ask(keeps);
    return newest;
  };
  const refresh = async () => {
    await read(false);
  };
  // Keeps what is shown if the answer doesn't arrive, for repeated looks at the same thing.
  const reload = () => read(true);
  // Shows what another answer has told. An older answer on its way no longer counts.
  const put = (value: T) => {
    running?.abort();
    setState({ status: "ready", value });
  };
  const clear = () => {
    running?.abort();
    setState({ status: "signed-out" });
  };
  onSettled(() => {
    void refresh();
    return () => running?.abort();
  });
  const value = () => {
    const current = state();
    return current.status === "ready" ? current.value : undefined;
  };
  return { status: () => state().status, value, refresh, reload, put, clear };
}
