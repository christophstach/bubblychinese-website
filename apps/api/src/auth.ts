import type { Portal } from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { createSelectSchema } from "drizzle-orm/effect-schema";
import { Schema } from "effect";
import { accept, claimFirstAdmin, isFirstAdmin } from "./acceptance";
import { requireAttempt, type Attempt } from "./attempts";
import { normalizeEmail, openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { hashPassword, verifyPassword } from "./passwords";
import * as schema from "./schema/auth";
import { rolesFor } from "./session";

export const SESSION_SECONDS: Record<Portal, number> = { members: 7 * 86_400, admin: 8 * 3600 };

const refused = (code: string) => new APIError("FORBIDDEN", { code, message: code });

interface CallbackContext {
  headers?: Headers | undefined;
  query?: Record<string, unknown> | undefined;
}

// Finds the invitation that started this trip to Google, if any.
async function enrollment(
  env: ApiEnv,
  portal: Portal,
  context: CallbackContext | null,
): Promise<Attempt | null> {
  const state = context?.query?.state;
  if (typeof state !== "string" || !context?.headers) return null;
  const attempt = await requireAttempt(env, context.headers, portal).catch((error: unknown) => {
    if (error instanceof Failure) return null;
    throw error;
  });
  return attempt?.oauthDigest === (await digest(state)) ? attempt : null;
}

const isLogin = Schema.is(Schema.Struct({ email: createSelectSchema(schema.user).fields.email }));

async function activate(env: ApiEnv, attempt: Attempt, userId: string) {
  const login = await openDb(env.DB)
    .select({ email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();
  if (!isLogin(login) || login.email !== attempt.email) throw refused("invitation_mismatch");
  try {
    await accept(env, attempt, userId);
  } catch (error) {
    if (error instanceof Failure) throw refused("invitation_unavailable");
    throw error;
  }
}

async function checkPassword(env: ApiEnv, hash: string, password: string) {
  const result = await verifyPassword(env, password, hash);
  // Moves this person to the current pepper. Each hash is unique, so it names one account.
  if (result === "outdated")
    await env.DB.prepare(
      "UPDATE account SET password=? WHERE provider_id='credential' AND password=?",
    )
      .bind(await hashPassword(env, password), hash)
      .run();
  return result !== "invalid";
}

function createAuth(env: ApiEnv, portal: Portal) {
  const origin = env.ORIGINS[portal];
  return betterAuth({
    appName: "Bubbly Chinese Academy",
    baseURL: origin,
    basePath: "/api/auth",
    secret: portal === "members" ? env.MEMBERS_AUTH_SECRET : env.ADMIN_AUTH_SECRET,
    trustedOrigins: [origin],
    database: drizzleAdapter(openDb(env.DB), { provider: "sqlite", schema }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        // Only an invitation or the first administrator may sign up, and the user hook checks it again.
        disableImplicitSignUp: true,
        // Calendar access is granted separately and never joins a sign-in.
        includeGrantedScopes: false,
        mapProfileToUser: () => ({ image: undefined }),
      },
    },
    // People can link Google themselves from settings. A matching address never links on its own.
    account: {
      accountLinking: { enabled: true, disableImplicitLinking: true },
      updateAccountOnSignIn: false,
    },
    // Accounts are only created from an invitation, never by the library's own route.
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: {
        hash: (password) => hashPassword(env, password),
        verify: ({ hash, password }) => checkPassword(env, hash, password),
      },
    },
    user: {
      additionalFields: { pendingAttemptId: { type: "string", required: false, input: false } },
    },
    session: {
      expiresIn: SESSION_SECONDS[portal],
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
      additionalFields: { audience: { type: "string", required: true, input: false } },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const attempt = await enrollment(env, portal, context);
            if (portal === "admin" && attempt === null) {
              if (!user.emailVerified || !(await isFirstAdmin(env, user.email)))
                throw refused("no_access");
              return { data: user };
            }
            if (attempt?.email !== normalizeEmail(user.email) || !user.emailVerified)
              throw refused("invitation_mismatch");
            return { data: { ...user, pendingAttemptId: attempt.id } };
          },
        },
      },
      account: {
        create: {
          // Sign-in needs Google's subject only, so its tokens are not kept.
          before: (account) =>
            Promise.resolve({
              data: { ...account, accessToken: null, refreshToken: null, idToken: null },
            }),
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            const attempt = await enrollment(env, portal, context);
            if (attempt) await activate(env, attempt, session.userId);
            else if (portal === "admin") await claimFirstAdmin(env, session.userId);
            const access = await rolesFor(env.DB, session.userId, portal);
            if (access.roles.length === 0) throw refused("no_access");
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
    // Faults are thrown to our own handler. The library would log them with query values.
    onAPIError: { errorURL: origin + "/login", throw: true },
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

// Runs the set-up once with placeholders, which makes the real one ten times faster. Nothing of it
// is kept, and without a cookie the library doesn't ask the database, so there is none.
export async function warmUpAuth(): Promise<void> {
  const origin = "https://start.invalid";
  const placeholder = "placeholder-placeholder-placeholder";
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const env = {
    ORIGINS: { public: origin, members: origin, admin: origin },
    MEMBERS_AUTH_SECRET: placeholder,
    GOOGLE_CLIENT_ID: placeholder,
    GOOGLE_CLIENT_SECRET: placeholder,
  } as ApiEnv;
  await createAuth(env, "members").api.getSession({ headers: new Headers() });
}
