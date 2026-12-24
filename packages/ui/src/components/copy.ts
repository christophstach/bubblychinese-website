import { createSignal } from "solid-js";

// Copies a text. If the browser refuses, the field is selected so it can be copied by hand.
export function createCopy(copied?: () => string | undefined) {
  const [outcome, setOutcome] = createSignal<"copied" | "blocked">();
  const copy = async (text: string, field: HTMLInputElement | HTMLTextAreaElement | undefined) => {
    try {
      await navigator.clipboard.writeText(text);
      setOutcome("copied");
    } catch {
      field?.select();
      setOutcome("blocked");
    }
  };
  const message = (what: string) => {
    const current = outcome();
    if (current === undefined) return "";
    return current === "copied"
      ? (copied?.() ?? "Copied. Now paste it into a message.")
      : "Your browser blocked copying. The " + what + " is selected, so copy it yourself.";
  };
  return { copy, message };
}
