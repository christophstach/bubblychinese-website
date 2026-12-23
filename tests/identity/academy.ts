import type { D1Database } from "@cloudflare/workers-types";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { build } from "vite";
import { tokensFor } from "../../apps/api/tests/googleAnswers";
import { migrate } from "../../apps/api/tests/migrate";

const PORTALS = ["members", "admin"] as const;
export type Portal = (typeof PORTALS)[number];
export const ORIGINS: Record<Portal, string> = {
  members: "http://localhost:4391",
  admin: "http://localhost:4392",
};
export const appDir = (name: string) =>
  fileURLToPath(new URL(`../../apps/${name}/`, import.meta.url));

const compatibility = {
  modules: true,
  compatibilityDate: "2026-12-01",
  compatibilityFlags: ["nodejs_compat"],
};
// Stands in for Cloudflare's edge, which passes each host to its own site.
const EDGE = `export default { fetch(request, env) {
  const headers = new Headers(request.headers);
  headers.delete("host");
  const site = new URL(request.url).port === "4392" ? env.ADMIN : env.MEMBERS;
  return site.fetch(new Request(request, { headers, redirect: "manual" }));
} }`;
const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// Joins the built site into the single module that Miniflare can load.
async function siteScript(portal: Portal): Promise<string> {
  const conditions = ["solid", "worker", "node", "import"];
  const result = await build({
    configFile: false,
    root: appDir(portal),
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
    resolve: { conditions },
    ssr: { noExternal: true, target: "webworker", resolve: { conditions } },
    build: {
      ssr: "dist/server/server.js",
      write: false,
      rolldownOptions: {
        external: [/^cloudflare:/u, /^node:/u],
        output: { codeSplitting: false },
      },
    },
  });
  const entry = [result]
    .flat()
    .flatMap((bundle) => ("output" in bundle ? bundle.output : []))
    .find((file) => file.type === "chunk");
  if (!entry) throw new Error(`Run pnpm build first: ${portal} has no server`);
  return entry.code;
}

let scripts: Promise<Record<Portal | "api", string>> | undefined;
const loadScripts = async () => ({
  members: await siteScript("members"),
  admin: await siteScript("admin"),
  api: await readFile(appDir("api") + "dist/index.js", "utf8"),
});

async function asset(portal: Portal, path: string): Promise<string | null> {
  if (extname(path) === "" || path.startsWith("/api/")) return null;
  const file = join(appDir(portal), "dist/client", path);
  const found = await stat(file).catch(() => null);
  return found?.isFile() ? file : null;
}

const HOP = new Set(["connection", "content-length", "transfer-encoding", "accept-encoding"]);

async function answer(
  mf: Miniflare,
  portal: Portal,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(request.url ?? "/", ORIGINS[portal]);
  const file = await asset(portal, url.pathname);
  if (file !== null) {
    response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    response.end(await readFile(file));
    return;
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of request as AsyncIterable<Uint8Array>) chunks.push(chunk);
  const headers = Object.entries(request.headers).flatMap(([name, value]) =>
    typeof value === "string" && !HOP.has(name) ? [[name, value] as [string, string]] : [],
  );
  const result = await mf.dispatchFetch(url.href, {
    method: request.method ?? "GET",
    headers,
    redirect: "manual",
    ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
  });
  response.statusCode = result.status;
  for (const [name, value] of result.headers)
    if (name !== "set-cookie") response.setHeader(name, value);
  const cookies = result.headers.getSetCookie();
  if (cookies.length > 0) response.setHeader("set-cookie", cookies);
  response.end(Buffer.from(await result.arrayBuffer()));
}

const secret = (name: string) => `${name}-test-secret`.padEnd(40, "x");

// Runs both built portals and the built API with an empty database and a simulated Google.
export async function startAcademy() {
  scripts ??= loadScripts();
  const script = await scripts;
  const contacted: string[] = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          ...compatibility,
          name: "edge",
          script: EDGE,
          serviceBindings: { MEMBERS: "members", ADMIN: "admin" },
        },
        ...PORTALS.map((portal) => ({
          ...compatibility,
          name: portal,
          script: script[portal],
          serviceBindings: { API: "api" },
          bindings: { SITE_URL: ORIGINS[portal] },
        })),
        {
          ...compatibility,
          name: "api",
          script: script.api,
          d1Databases: ["DB"],
          outboundService: async (request: { url: string; text: () => Promise<string> }) => {
            contacted.push(request.url);
            return request.url === "https://oauth2.googleapis.com/token"
              ? tokensFor(await request.text())
              : new Response(null, { status: 502 });
          },
          bindings: {
            STAGE: "test",
            ORIGINS: { ...ORIGINS, public: "http://localhost:4390" },
            ADMIN_EMAIL: "ines@example.test",
            MEMBERS_AUTH_SECRET: secret("members"),
            ADMIN_AUTH_SECRET: secret("admin"),
            MAIL_SECRET: secret("mail"),
            PASSWORD_PEPPER: secret("pepper"),
            GOOGLE_CLIENT_ID: "google-test-client",
            GOOGLE_CLIENT_SECRET: secret("google"),
          },
        },
      ],
    }),
  );
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await mf.getD1Database("DB", "api");
  await migrate(db);
  const servers = PORTALS.map((portal) =>
    createServer((request, response) => {
      answer(mf, portal, request, response).catch((error: unknown) => {
        response.statusCode = 500;
        response.end(String(error));
      });
    }).listen(Number(new URL(ORIGINS[portal]).port)),
  );
  return {
    db,
    contacted,
    stop: async () => {
      await Promise.all(
        servers.map(
          (server) =>
            new Promise((resolve) => {
              server.close(resolve);
              server.closeAllConnections();
            }),
        ),
      );
      await mf.dispose();
    },
  };
}
