import type { FailureTag } from "@bubblychinese/contracts";

// The only errors whose meaning reaches a browser. Anything else becomes a temporary failure.
export class Failure extends Error {
  readonly tag: FailureTag;
  constructor(tag: FailureTag) {
    super(tag);
    this.tag = tag;
  }
}
