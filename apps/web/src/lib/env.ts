import { SITE_META } from "../data/content";

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function getAppUrl(): string {
  return nonEmpty(import.meta.env.VITE_APP_URL) ?? SITE_META.defaultAppUrl;
}

export function getSiteOrigin(): string {
  return (nonEmpty(import.meta.env.VITE_SITE_URL) ?? "https://bubblychinese.academy").replace(
    /\/+$/u,
    "",
  );
}

// Where students sign in and book their lessons.
export function getMembersUrl(): string {
  return nonEmpty(import.meta.env.VITE_MEMBERS_URL) ?? "https://members.bubblychinese.academy";
}
