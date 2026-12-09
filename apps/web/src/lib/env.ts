import { SITE_META } from "../data/content";

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function getAppUrl(): string {
  return nonEmpty(import.meta.env.VITE_APP_URL) ?? SITE_META.defaultAppUrl;
}

export function getAppHostname(): string {
  try {
    return new URL(getAppUrl()).host;
  } catch {
    return "app.bubblychinese.academy";
  }
}

export function getSiteOrigin(): string {
  return (nonEmpty(import.meta.env.VITE_SITE_URL) ?? "https://bubblychinese.academy").replace(
    /\/+$/u,
    "",
  );
}

export function getCalendlyIntroUrl(): string {
  const override =
    nonEmpty(import.meta.env.VITE_CALENDLY_INTRO_URL) ??
    nonEmpty(import.meta.env.VITE_CALENDLY_URL);
  return override ?? SITE_META.calendlyIntroUrl;
}

export function getCalendlyClassUrl(): string {
  const override = nonEmpty(import.meta.env.VITE_CALENDLY_CLASS_URL);
  return override ?? SITE_META.calendlyClassUrl;
}

export function getCalendlyUrl(plan?: string): string {
  if (plan && plan !== "consultation") {
    return getCalendlyClassUrl();
  }
  return getCalendlyIntroUrl();
}
