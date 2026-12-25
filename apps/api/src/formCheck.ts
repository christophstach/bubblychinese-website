import { MIN_FILL_MS, type FormCheck } from "@bubblychinese/contracts";
import { Failure } from "./failure";

export function checkForm(form: FormCheck): void {
  if (form.website !== "" || !Number.isFinite(form.filledMs) || form.filledMs < MIN_FILL_MS) {
    throw new Failure("Validation");
  }
}
