import { SITE_META } from "../data/content";

export function getAppUrl(): string {
  return import.meta.env.VITE_APP_URL || SITE_META.defaultAppUrl;
}

export function getSiteOrigin(): string {
  return (import.meta.env.VITE_SITE_URL || "https://bubblychinese.academy").replace(/\/+$/, "");
}

export function getCalendlyUrl(): string | undefined {
  const raw = import.meta.env.VITE_CALENDLY_URL?.trim();
  return raw ? raw : undefined;
}
