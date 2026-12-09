import { SITE_META } from "../data/content";

export function getAppUrl(): string {
  return import.meta.env.VITE_APP_URL?.trim() || SITE_META.defaultAppUrl;
}

export function getAppHostname(): string {
  try {
    return new URL(getAppUrl()).host;
  } catch {
    return "app.bubblychinese.academy";
  }
}

export function getSiteOrigin(): string {
  return (import.meta.env.VITE_SITE_URL?.trim() || "https://bubblychinese.academy").replace(
    /\/+$/,
    "",
  );
}

export function getCalendlyIntroUrl(): string {
  const override =
    import.meta.env.VITE_CALENDLY_INTRO_URL?.trim() || import.meta.env.VITE_CALENDLY_URL?.trim();
  return override || SITE_META.calendlyIntroUrl;
}

export function getCalendlyClassUrl(): string {
  const override = import.meta.env.VITE_CALENDLY_CLASS_URL?.trim();
  return override || SITE_META.calendlyClassUrl;
}

export function getCalendlyUrl(plan?: string): string {
  if (plan && plan !== "consultation") {
    return getCalendlyClassUrl();
  }
  return getCalendlyIntroUrl();
}
