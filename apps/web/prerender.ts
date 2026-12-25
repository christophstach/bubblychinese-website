import { createHash } from "node:crypto";
import { appendFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin, ResolvedConfig } from "vite";
import { DEFAULT_SITE_URL } from "./src/lib/site-url.ts";

// These pages are the same for every visitor. Cloudflare serves them as files, without the Worker.
const PAGES = ["/", "/classes", "/pricing", "/about", "/imprint", "/privacy"];

interface BuiltSite {
  default: { fetch: (request: Request) => Promise<Response> };
}

const isBuiltSite = (site: unknown): site is BuiltSite =>
  typeof site === "object" &&
  site !== null &&
  "default" in site &&
  typeof site.default === "object" &&
  site.default !== null &&
  "fetch" in site.default &&
  typeof site.default.fetch === "function";

// The deployment passes its settings as `define`, a plain build reads them from the environment.
function siteOrigin(config: ResolvedConfig): string {
  const defined: unknown = config.define?.["import.meta.env.VITE_SITE_URL"];
  const value: unknown =
    typeof defined === "string" ? JSON.parse(defined) : config.env.VITE_SITE_URL;
  return new URL(typeof value === "string" && value.trim() ? value.trim() : DEFAULT_SITE_URL)
    .origin;
}

// A file can't carry a new nonce for every visit, so its policy names the page's scripts by hash.
export function withHashes(html: string, policy: string): { html: string; policy: string } {
  const nonce = /'nonce-(?<value>[^']+)'/u.exec(policy)?.groups?.value;
  if (nonce === undefined) throw new Error("The page has no nonce");
  const plain = html.replaceAll(` nonce="${nonce}"`, "");
  if (plain.includes(nonce)) throw new Error("The page uses its nonce in an unknown place");
  const hashes = new Set<string>();
  for (const { groups } of plain.matchAll(
    /<script\b(?<attributes>[^>]*)>(?<code>.*?)<\/script>/gsu,
  )) {
    const attributes = groups?.attributes ?? "";
    // The policy allows the site's own files, and browsers never run data.
    if (/\ssrc=/u.test(attributes) || attributes.includes("application/ld+json")) continue;
    const hash = createHash("sha256")
      .update(groups?.code ?? "")
      .digest("base64");
    hashes.add(`'sha256-${hash}'`);
  }
  return { html: plain, policy: policy.replace(`'nonce-${nonce}'`, [...hashes].join(" ")) };
}

// Writes the finished pages next to the static files, with the headers the Worker would send.
export function prerender(): Plugin {
  return {
    name: "bubblychinese:prerender",
    apply: "build",
    enforce: "post",
    // Runs once for the whole site instead of once per environment.
    sharedDuringBuild: true,
    buildApp: {
      order: "post",
      async handler(builder) {
        const { config, environments } = builder;
        const { client, ssr } = environments;
        if (!client || !ssr) throw new Error("The site has no server or client");
        // Vite would otherwise build what is still missing only after this.
        if (!client.isBuilt) await builder.build(client);
        if (!ssr.isBuilt) await builder.build(ssr);
        const folder = path.resolve(config.root, client.config.build.outDir);
        const server = path.resolve(config.root, ssr.config.build.outDir, "server.js");
        // The file only exists after the build, so its type is unknown until now.
        const site: unknown = await import(pathToFileURL(server).href);
        if (!isBuiltSite(site)) throw new Error("The built server answers no requests");
        const origin = siteOrigin(config);
        const rules = await Promise.all(
          PAGES.map(async (page) => {
            const response = await site.default.fetch(new Request(origin + page));
            if (response.status !== 200)
              throw new Error(`${page} answered ${response.status} while building`);
            const { headers } = response;
            const { html, policy } = withHashes(
              await response.text(),
              headers.get("content-security-policy") ?? "",
            );
            await writeFile(path.join(folder, page === "/" ? "index.html" : `${page}.html`), html);
            // Files already get the other headers from `public/_headers`, and browsers ask for a
            // changed file on every visit.
            const own = ["strict-transport-security", "x-robots-tag"].flatMap((name) => {
              const value = headers.get(name);
              return value === null ? [] : [`  ${name}: ${value}`];
            });
            return [page, `  content-security-policy: ${policy}`, ...own].join("\n");
          }),
        );
        await appendFile(path.join(folder, "_headers"), `\n${rules.join("\n\n")}\n`);
      },
    },
  };
}
