import type { FailureTag, Warning } from "@bubblychinese/contracts";
import { TaggedError } from "effect/Data";

// The only errors whose meaning reaches a browser. Anything else becomes a temporary failure.
export class Failure extends TaggedError("Failure")<{ tag: FailureTag; message: string }> {
  constructor(tag: FailureTag) {
    super({ tag, message: tag });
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
