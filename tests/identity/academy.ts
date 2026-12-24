import type { D1Database } from "@cloudflare/workers-types";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { build } from "vite";
import { CALENDAR_CLIENT, SimulatedCalendar } from "../../apps/api/tests/calendarGoogle";
import { tokensFor } from "../../apps/api/tests/googleAnswers";
import { migrate } from "../../apps/api/tests/migrate";

const SITES = ["public", "members", "admin"] as const;
type Site = (typeof SITES)[number];
export type Portal = Exclude<Site, "public">;
export const ORIGINS: Record<Site, string> = {
  public: "http://localhost:4390",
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
  const sites = { 4390: env.PUBLIC, 4391: env.MEMBERS, 4392: env.ADMIN };
  return sites[new URL(request.url).port].fetch(new Request(request, { headers, redirect: "manual" }));
} }`;
const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const siteDir = (site: Site) => appDir(site === "public" ? "web" : site);

// Passes on only the site itself. The local runtime refuses the shared values that the build
// also exports, although Cloudflare accepts them.
const ENTRY = "virtual:site";
const onlyDefault = (file: string) => ({
  name: "only-default",
  resolveId: (id: string) => (id === ENTRY ? id : undefined),
  load: (id: string) =>
    id === ENTRY ? `export { default } from ${JSON.stringify(file)};` : undefined,
});

// Joins the built site into the single module that Miniflare can load.
async function siteScript(site: Site): Promise<string> {
  const conditions = ["solid", "worker", "node", "import"];
  const result = await build({
    configFile: false,
    root: siteDir(site),
    logLevel: "silent",
    plugins: [onlyDefault(siteDir(site) + "dist/server/server.js")],
    define: { "process.env.NODE_ENV": '"production"' },
    resolve: { conditions },
    ssr: { noExternal: true, target: "webworker", resolve: { conditions } },
    build: {
      ssr: true,
      write: false,
      rolldownOptions: {
        input: ENTRY,
        external: [/^cloudflare:/u, /^node:/u],
        output: { codeSplitting: false },
      },
    },
  });
  const entry = [result]
    .flat()
    .flatMap((bundle) => ("output" in bundle ? bundle.output : []))
    .find((file) => file.type === "chunk");
  if (!entry) throw new Error(`Run pnpm build first: ${site} has no server`);
  return entry.code;
}

let scripts: Promise<Record<Site | "api", string>> | undefined;
const loadScripts = async () => ({
  public: await siteScript("public"),
  members: await siteScript("members"),
  admin: await siteScript("admin"),
  api: await readFile(appDir("api") + "dist/index.js", "utf8"),
});

async function asset(site: Site, path: string): Promise<string | null> {
  if (extname(path) === "" || path.startsWith("/api/")) return null;
  const file = join(siteDir(site), "dist/client", path);
  const found = await stat(file).catch(() => null);
  return found?.isFile() ? file : null;
}

const HOP = new Set(["connection", "content-length", "transfer-encoding", "accept-encoding"]);

async function answer(
  mf: Miniflare,
  site: Site,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(request.url ?? "/", ORIGINS[site]);
  const file = await asset(site, url.pathname);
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

// Runs the three built sites and the built API with an empty database and a simulated Google.
export async function startAcademy() {
  scripts ??= loadScripts();
  const script = await scripts;
  const contacted: string[] = [];
  const calendar = new SimulatedCalendar();
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          ...compatibility,
          name: "edge",
          script: EDGE,
          serviceBindings: { PUBLIC: "public", MEMBERS: "members", ADMIN: "admin" },
        },
        ...SITES.map((site) => ({
          ...compatibility,
          name: site,
          script: script[site],
          serviceBindings: { API: "api" },
          bindings: { SITE_URL: ORIGINS[site] },
        })),
        {
          ...compatibility,
          name: "api",
          script: script.api,
          d1Databases: ["DB"],
          outboundService: async (request: {
            url: string;
            method: string;
            headers: { get: (name: string) => string | null };
            text: () => Promise<string>;
          }) => {
            contacted.push(request.url);
            const body = await request.text();
            const answered = calendar.answer({
              method: request.method,
              url: request.url,
              authorization: request.headers.get("authorization"),
              body,
            });
            if (answered) return answered;
            return request.url === "https://oauth2.googleapis.com/token"
              ? tokensFor(body)
              : new Response(null, { status: 502 });
          },
          bindings: {
            STAGE: "test",
            ORIGINS,
            ADMIN_EMAIL: "ines@example.test",
            MAIL_REDIRECT: "redirect@example.test",
            MEMBERS_AUTH_SECRET: secret("members"),
            ADMIN_AUTH_SECRET: secret("admin"),
            MAIL_SECRET: secret("mail"),
            PASSWORD_PEPPER: secret("pepper"),
            GOOGLE_CLIENT_ID: "google-test-client",
            GOOGLE_CLIENT_SECRET: secret("google"),
            CALENDAR_CLIENT_ID: CALENDAR_CLIENT.id,
            CALENDAR_CLIENT_SECRET: CALENDAR_CLIENT.secret,
            CALENDAR_SECRET: secret("calendar"),
          },
        },
      ],
    }),
  );
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await mf.getD1Database("DB", "api");
  await migrate(db);
  const apiWorker = await mf.getWorker("api");
  const runSchedule = async () => {
    const result = await apiWorker.scheduled({ cron: "* * * * *" });
    if (result.outcome !== "ok") throw new Error(`Schedule failed: ${result.outcome}`);
  };
  const servers = SITES.map((site) =>
    createServer((request, response) => {
      answer(mf, site, request, response).catch((error: unknown) => {
        response.statusCode = 500;
        response.end(String(error));
      });
    }).listen(Number(new URL(ORIGINS[site]).port)),
  );
  return {
    db,
    contacted,
    calendar,
    runSchedule,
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
