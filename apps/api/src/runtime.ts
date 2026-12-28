import type { D1Database, RateLimit } from "@cloudflare/workers-types";
import { Effect, Result, Schema, SchemaIssue } from "effect";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import type { MailBinding } from "./mail";
import type { OperationName } from "./report";

const hasMethods = <Name extends string>(
  value: unknown,
  names: readonly Name[],
): value is Record<Name, unknown> =>
  typeof value === "object" &&
  value !== null &&
  names.every((name) => typeof Reflect.get(value, name) === "function");

const Database = Schema.declare((value): value is D1Database =>
  hasMethods(value, ["prepare", "batch"]),
);
const RequestLimit = Schema.declare((value): value is RateLimit => hasMethods(value, ["limit"]));
const Mail = Schema.declare((value): value is MailBinding => hasMethods(value, ["send"]));
// Exactly what browsers send as their origin, because requests are compared with it.
const Origin = Schema.String.check(
  Schema.makeFilter((value) => URL.parse(value)?.origin === value),
);
const Text = Schema.NonEmptyString;
// May be empty, which means the same as missing.
const Setting = Schema.optionalKey(Schema.String);

const Bindings = Schema.Struct({
  STAGE: Text,
  ORIGINS: Schema.Struct({ public: Origin, members: Origin, admin: Origin }),
  DB: Database,
  // Stops floods before they reach the database. The exact limits are kept there.
  REQUEST_LIMIT: RequestLimit,
  MEMBERS_AUTH_SECRET: Text,
  ADMIN_AUTH_SECRET: Text,
  MAIL_SECRET: Text,
  // Mixed into every password hash. Losing it makes all passwords unusable.
  PASSWORD_PEPPER: Text,
  // Keep the old value here after a change until everyone has signed in again.
  PASSWORD_PEPPER_PREVIOUS: Setting,
  // The administrator to invite while none exists.
  ADMIN_EMAIL: Setting,
  // Required outside production. All mail goes here instead of to students.
  MAIL_REDIRECT: Setting,
  MAIL_FROM: Setting,
  // Cloudflare Email Service. The free plan only reaches verified addresses of the account.
  EMAIL: Schema.optionalKey(Mail),
  GOOGLE_CLIENT_ID: Text,
  GOOGLE_CLIENT_SECRET: Text,
  // A Google project of its own, so its warning and limits never touch sign-in.
  CALENDAR_CLIENT_ID: Text,
  CALENDAR_CLIENT_SECRET: Text,
  // Seals the calendar's refresh token and Zoom's client secret, and signs visitors' links. After
  // a change Ines has to connect both again, and links sent before stop working.
  CALENDAR_SECRET: Text,
});
export type ApiBindings = typeof Bindings.Type;

const decode = Schema.decodeUnknownResult(Bindings, { errors: "all" });
const issuesOf = SchemaIssue.makeFormatterStandardSchemaV1();

// Holds names only, never values. The scheduled run fails with it, which Cloudflare logs.
export class InvalidBindings extends Error {
  readonly code: string;
  constructor(names: readonly string[]) {
    const code = names.join(", ");
    super("Missing or invalid bindings: " + code);
    this.name = "InvalidBindings";
    this.code = code;
  }
}

// Stands in for the environment while the Worker starts. Whatever asks for it then is a mistake.
export function noEnvironment(): ApiEnv {
  throw new Error("There is no environment before the first request");
}

// Prepares the check. The first one takes several times as long as the next.
export function warmUpBindings(): void {
  decode({});
}

export function decodeBindings(input: unknown): ApiBindings {
  const result = decode(input);
  if (Result.isSuccess(result)) return result.success;
  // The library's own messages can repeat a value, so only the places are kept.
  const names = issuesOf(result.failure.issue).issues.map(({ path = [] }) =>
    path.map((part) => String(typeof part === "object" ? part.key : part)).join("."),
  );
  throw new InvalidBindings(names);
}

// Known failures keep their type. Anything else is a defect, which the boundary reports and hides.
export const fromPromise = <A>(operation: () => Promise<A>): Effect.Effect<A, Failure> =>
  Effect.promise(operation).pipe(
    Effect.catchDefect((error) =>
      error instanceof Failure ? Effect.fail(error) : Effect.die(error),
    ),
  );

// Runs an operation of a service. Its name also appears in traces.
export const named = <A>(
  name: OperationName,
  operation: () => Promise<A>,
): Effect.Effect<A, Failure> => Effect.withSpan(fromPromise(operation), name);
