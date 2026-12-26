const SITES = ["public", "members", "admin"] as const;
type Site = (typeof SITES)[number];
export type Origins = Record<Site, string>;
type Configured = Partial<Record<Site | "domain", string | undefined>>;

const LABELS: Record<Site, string> = { public: "", members: "members", admin: "admin" };

// Production uses members.<domain>. Staging uses staging-members.<domain>, because
// Cloudflare's free certificate covers only one level of subdomains.
function hostOn(domain: string, stage: string, site: Site) {
  const label = [stage === "production" ? "" : stage, LABELS[site]].filter(Boolean).join("-");
  return label ? `${label}.${domain}` : domain;
}

function stageKind(url: URL): "local" | "staging" | "production" {
  if (url.hostname === "localhost") return "local";
  return /^staging[.-]/u.test(url.hostname) || url.hostname.endsWith(".workers.dev")
    ? "staging"
    : "production";
}

function checked(stage: string, site: Site, value: string): string {
  const url = URL.parse(value);
  const local = url?.hostname === "localhost";
  if (url?.origin !== value || url.protocol !== (local ? "http:" : "https:"))
    throw new Error(`The ${site} address must look like https://host, not ${value}`);
  const expected = stage === "production" || stage === "staging" ? stage : "local";
  if (stageKind(url) !== expected)
    throw new Error(`The ${site} address ${value} does not belong to ${stage}`);
  return value;
}

// The API trusts exactly these addresses, so a missing or doubtful one stops the deploy.
export function stageOrigins(stage: string, config: Configured): Origins {
  const origin = (site: Site) => {
    const value =
      config[site] ?? (config.domain && `https://${hostOn(config.domain, stage, site)}`);
    if (!value) throw new Error(`Set the ${site} address for ${stage}`);
    return checked(stage, site, value);
  };
  const origins = { public: origin("public"), members: origin("members"), admin: origin("admin") };
  if (new Set(Object.values(origins)).size < SITES.length)
    throw new Error("Each site needs its own address");
  return origins;
}

// How often one network may ask one public route of the API, in each Cloudflare location. The exact
// limits in the database allow a person at most 100 requests in ten minutes, so 200 at the turn of
// two such windows. Only a flood gets past that.
export const REQUEST_LIMIT = { limit: 240, period: 60 } as const;

// Counters belong to the account, not to the Worker, so every stage needs its own.
const limitNamespace = (stage: string) =>
  stage === "production" ? 1001 : stage === "staging" ? 1002 : 1003;

// For every Worker. Request logs would hold addresses with one-time sign-in codes. Reported errors
// are still kept.
export const OBSERVABILITY = {
  enabled: true,
  logs: { enabled: true, invocationLogs: false },
} as const;

// Names and addresses of the private platform. The API is reachable only through bindings.
export function platformLayout(stage: string, origins: Origins) {
  const suffix = stage === "production" ? "" : `-${stage}`;
  const portal = (site: "members" | "admin") => {
    const host = new URL(origins[site]).hostname;
    const workersDev = host === "localhost" || host.endsWith(".workers.dev");
    return {
      name: `bubblychinese-${site}${suffix}`,
      workersDev,
      observability: OBSERVABILITY,
      ...(workersDev ? {} : { domain: host }),
    };
  };
  return {
    database: `bubblychinese-db${suffix}`,
    api: { name: `bubblychinese-api${suffix}`, workersDev: false, observability: OBSERVABILITY },
    requestLimit: { namespaceId: limitNamespace(stage), simple: REQUEST_LIMIT },
    members: portal("members"),
    admin: portal("admin"),
  };
}
