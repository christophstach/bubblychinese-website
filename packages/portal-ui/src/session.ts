import type { FailureTag, Range } from "@bubblychinese/contracts";
import { onSettled } from "solid-js";
import type { Result } from "./client";
import { go, loginPath } from "./navigation";

// Leads to the sign-in page, keeping where the person was so they return after signing in.
export function goToLogin(): void {
  go(loginPath());
}

// Leads to the sign-in page if the session is over, as every page does when it loads.
export function leaveIfEnded(failure: FailureTag): boolean {
  const ended = failure === "Unauthenticated" || failure === "Forbidden";
  if (ended) goToLogin();
  return ended;
}

// Reads free times for a picker.
export const timesFrom =
  (read: (range: Range, signal: AbortSignal) => Promise<Result<readonly Range[]>>) =>
  async (range: Range, signal: AbortSignal) => {
    const answer = await read(range, signal);
    if (!answer.ok && !signal.aborted) leaveIfEnded(answer.failure);
    return answer;
  };

// Whether the component is gone. Code that waited for an answer has to ask before it goes on,
// because it can no longer read what the component was given.
export function createLeft(): () => boolean {
  let left = false;
  onSettled(() => () => {
    left = true;
  });
  return () => left;
}
