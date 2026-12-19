interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_APP_URL?: string;
  readonly VITE_CALENDLY_INTRO_URL?: string;
  readonly VITE_CALENDLY_URL?: string;
  readonly VITE_CALENDLY_CLASS_URL?: string;
}

declare module "cloudflare:workers" {
  export const env: Readonly<Record<string, unknown>>;
}
