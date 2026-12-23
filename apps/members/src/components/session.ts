import type { LessonKind, Range } from "@bubblychinese/contracts";
import type { FailureTag } from "@bubblychinese/contracts/constants";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { go } from "@bubblychinese/portal-ui/navigation";

// Leads to the sign-in page if the session is over, as every page does when it loads.
export function leaveIfEnded(failure: FailureTag): boolean {
  const ended = failure === "Unauthenticated" || failure === "Forbidden";
  if (ended) go("/login");
  return ended;
}

export const loadTimes =
  (lesson: { kind: LessonKind; moving?: string }) => async (range: Range, signal: AbortSignal) => {
    const answer = await portalClient.times(lesson, range, signal);
    if (!answer.ok && !signal.aborted) leaveIfEnded(answer.failure);
    return answer;
  };
