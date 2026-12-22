import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "vite";

export const ORIGINS = {
  members: "https://members.example.test",
  admin: "https://admin.example.test",
  public: "https://public.example.test",
};

// Stands in for a site Worker. The API has no public address and is reached only like this.
const SITE = `export default { fetch(request, env) {
  const headers = new Headers(request.headers);
  headers.delete("host");
  return env.API.fetch(new Request(request, { headers, redirect: "manual" }));
} }`;

const compatibility = {
  modules: true,
  compatibilityDate: "2026-12-01",
  compatibilityFlags: ["nodejs_compat"],
};

// Builds the deployable module and runs it on workerd behind a private binding.
export async function builtWorker() {
  const outDir = await mkdtemp(join(tmpdir(), "academy-api-"));
  try {
    const root = fileURLToPath(new URL("..", import.meta.url));
    await build({ root, logLevel: "silent", build: { outDir, emptyOutDir: true } });
    const script = await readFile(join(outDir, "index.js"), "utf8");
    return new Miniflare(
      convertV4MiniflareOptions({
        workers: [
          { ...compatibility, name: "site", script: SITE, serviceBindings: { API: "api" } },
          {
            ...compatibility,
            name: "api",
            script,
            d1Databases: ["DB"],
            bindings: {
              STAGE: "test",
              ORIGINS,
              MEMBERS_AUTH_SECRET: "members-test-secret-members-test-secret",
              ADMIN_AUTH_SECRET: "admin-test-secret-admin-test-secret-xx",
              MAIL_SECRET: "mail-test-secret-mail-test-secret-xxxx",
              GOOGLE_CLIENT_ID: "google-test-client",
              GOOGLE_CLIENT_SECRET: "google-test-secret",
            },
          },
        ],
      }),
    );
  } finally {
    await rm(outDir, { recursive: true });
  }
}
