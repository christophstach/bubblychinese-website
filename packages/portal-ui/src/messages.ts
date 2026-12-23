import type { FailureTag, Portal } from "@bubblychinese/contracts";

export const portalName = (portal: Portal) =>
  portal === "members" ? "student portal" : "admin portal";

const GENERAL: Partial<Record<FailureTag, string>> = {
  Throttled: "Too many attempts. Wait ten minutes, then try again.",
  Validation: "Check what you entered and try again.",
};

export const failureMessage = (
  failure: FailureTag,
  specific: Partial<Record<FailureTag, string>> = {},
) =>
  specific[failure] ??
  GENERAL[failure] ??
  "Something went wrong on our side. Check your connection and try again.";

// Codes that a trip to Google can bring back.
export function arrivalMessage(code: string, portal: Portal): string {
  switch (code) {
    case "no_access":
      return "This account doesn’t have access to the " + portalName(portal) + ".";
    case "signup_disabled":
      return "There is no account for that Google address yet. Open the link in your invitation email first.";
    case "account_not_linked":
      return "This address signs in with a password. Sign in with it, then connect Google in Settings.";
    case "access_denied":
      return "Google sign-in was cancelled.";
    case "invitation_mismatch":
      return "That Google account uses a different email address. Choose the account your invitation was sent to, or create a password.";
    case "invitation_unavailable":
      return "This invitation can’t be used right now. Ask Ines for a new one.";
    case "email_does_not_match":
      return "That Google account uses a different email address from this account.";
    case "account_already_linked_to_different_user":
      return "That Google account is already connected to another account.";
    default:
      return "Google sign-in didn’t finish. Please try again.";
  }
}
