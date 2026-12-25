interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_STAGE?: string;
  readonly VITE_APP_URL?: string;
  readonly VITE_MEMBERS_URL?: string;
}

declare module "cloudflare:workers" {
  export const env: Readonly<Record<string, unknown>>;
}
