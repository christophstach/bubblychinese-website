import type { FailureTag, Warning } from "@bubblychinese/contracts";

// The only errors whose meaning reaches a browser. Anything else becomes a temporary failure.
export class Failure extends Error {
  readonly tag: FailureTag;
  constructor(tag: FailureTag) {
    super(tag);
    this.tag = tag;
  }
}

// Ines has to confirm all of these first.
export class Unconfirmed extends Failure {
  readonly warnings: Warning[];
  constructor(warnings: Warning[]) {
    super("Conflict");
    this.warnings = warnings;
  }
}
