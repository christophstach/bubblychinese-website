import { createSignal, onSettled } from "solid-js";
import type { Result } from "./client";
import { go } from "./navigation";

export type PrivateState<T> =
  | { status: "loading" | "signed-out" | "failed" }
  | { status: "ready"; value: T };

// Holds private data in memory only, and only while access is confirmed.
export function createPrivate<T>(load: (signal: AbortSignal) => Promise<Result<T>>) {
  const [state, setState] = createSignal<PrivateState<T>>({ status: "loading" });
  let running: AbortController | undefined;

  const refresh = async () => {
    running?.abort();
    const request = new AbortController();
    running = request;
    const result = await load(request.signal);
    // A newer request or a sign-out has replaced this one.
    if (request.signal.aborted) return;
    if (result.ok) {
      setState({ status: "ready", value: result.value });
      return;
    }
    const ended = result.failure === "Unauthenticated" || result.failure === "Forbidden";
    setState({ status: ended ? "signed-out" : "failed" });
    if (ended) go("/login");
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
  return { status: () => state().status, value, refresh, clear };
}
