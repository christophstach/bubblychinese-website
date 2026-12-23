interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
}

declare module "cloudflare:workers" {
  export const env: Readonly<Record<string, unknown>>;
}
