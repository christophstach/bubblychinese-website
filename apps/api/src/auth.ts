import type { Portal } from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { openDb } from "./db";
import type { ApiEnv } from "./index";
import * as schema from "./schema/auth";
import { rolesFor } from "./session";

export const SESSION_SECONDS: Record<Portal, number> = { members: 7 * 86_400, admin: 8 * 3600 };

function createAuth(env: ApiEnv, portal: Portal) {
  const origin = env.ORIGINS[portal];
  return betterAuth({
    appName: "Bubbly Chinese Academy",
    baseURL: origin,
    basePath: "/api/auth",
    secret: portal === "members" ? env.MEMBERS_AUTH_SECRET : env.ADMIN_AUTH_SECRET,
    trustedOrigins: [origin],
    database: drizzleAdapter(openDb(env.DB), { provider: "sqlite", schema }),
    // Accounts are only created from a verified invitation, never from these endpoints.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        disableSignUp: true,
        disableImplicitSignUp: true,
      },
    },
    account: { accountLinking: { enabled: false } },
    session: {
      expiresIn: SESSION_SECONDS[portal],
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
      additionalFields: { audience: { type: "string", required: true, input: false } },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const access = await rolesFor(env.DB, session.userId, portal);
            if (access.roles.length === 0) throw new APIError("FORBIDDEN");
            return { data: { ...session, audience: portal } };
          },
        },
      },
    },
    // The forwarder passes only cookies carrying this portal's __Host- prefix.
    advanced: {
      useSecureCookies: false,
      cookiePrefix: "__Host-" + portal,
      defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: "lax", path: "/" },
    },
    onAPIError: { errorURL: origin + "/login" },
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}

// Setup is too costly to repeat within the free plan's CPU limit. An instance holds
// configuration only, never a signed-in person, so requests can share it.
const instances = new WeakMap<D1Database, Map<string, ReturnType<typeof createAuth>>>();

export function authFor(env: ApiEnv, portal: Portal) {
  const cached = instances.get(env.DB) ?? new Map<string, ReturnType<typeof createAuth>>();
  instances.set(env.DB, cached);
  const key =
    portal + ":" + (portal === "members" ? env.MEMBERS_AUTH_SECRET : env.ADMIN_AUTH_SECRET);
  const auth = cached.get(key) ?? createAuth(env, portal);
  cached.set(key, auth);
  return auth;
}
