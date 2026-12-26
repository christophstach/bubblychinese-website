import { Context, Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import {
  EnrollPasswordSchema,
  GoogleSignInSchema,
  GoogleStartSchema,
  MethodSchema,
  MethodsSchema,
  NewPasswordSchema,
  RecoveryRequestSchema,
  RecoverySchema,
  SignInSchema,
} from "./accounts";
import type { Change } from "./constants";
import { StatusErrors } from "./errors";
import { FormCheckSchema } from "./orders";

export const RecoveryFormSchema = Schema.Struct({
  ...RecoveryRequestSchema.fields,
  form: FormCheckSchema,
});

// These requests have no key, and other POSTs without one only look something up. The browser
// learns here what it has to forget.
export const Changes = Context.Reference<Change | null>("academy/Changes", {
  defaultValue: () => null,
});

const start = { success: GoogleStartSchema, error: StatusErrors };
const change = { success: HttpApiSchema.NoContent, error: StatusErrors };

export const AuthGroup = HttpApiGroup.make("auth").add(
  HttpApiEndpoint.get("methods", "/api/auth/methods", {
    success: MethodsSchema,
    error: StatusErrors,
  }),
  HttpApiEndpoint.post("signInWithPassword", "/api/auth/sign-in/email", {
    payload: SignInSchema,
    ...change,
  }).annotate(Changes, "session"),
  HttpApiEndpoint.post("signInWithGoogle", "/api/auth/sign-in/google", {
    payload: GoogleSignInSchema,
    ...start,
  }),
  HttpApiEndpoint.post("signOut", "/api/auth/sign-out", change).annotate(Changes, "session"),
  HttpApiEndpoint.post("enrollWithGoogle", "/api/auth/enroll/google", start),
  // Creates the account. Signing in is another request.
  HttpApiEndpoint.post("enrollWithPassword", "/api/auth/enroll/password", {
    payload: EnrollPasswordSchema,
    ...change,
  }).annotate(Changes, "data"),
  HttpApiEndpoint.post("linkGoogle", "/api/auth/methods/google", start),
  // Ends every other session.
  HttpApiEndpoint.post("setPassword", "/api/auth/methods/password", {
    payload: NewPasswordSchema,
    ...change,
  }).annotate(Changes, "data"),
  HttpApiEndpoint.post("unlinkMethod", "/api/auth/methods/unlink", {
    payload: MethodSchema,
    ...change,
  }).annotate(Changes, "data"),
  // The same answer whether or not the address has an account.
  HttpApiEndpoint.post("requestRecovery", "/api/auth/recovery/request", {
    payload: RecoveryFormSchema,
    ...change,
  }),
  // Ends every session.
  HttpApiEndpoint.post("completeRecovery", "/api/auth/recovery/complete", {
    payload: RecoverySchema,
    ...change,
  }).annotate(Changes, "session"),
);

const redirect = HttpApiSchema.WithHeaders(HttpApiSchema.Empty(302), { location: Schema.String });
const text = Schema.optionalKey(Schema.String);
export const CallbackQuerySchema = Schema.Struct({ state: text, code: text, error: text });

// Google sends the browser itself here, so these aren't part of AcademyApi and no code can fetch
// them. Both always lead on to a page of the same portal, with ?error= if something went wrong.
export const NavigationGroup = HttpApiGroup.make("navigation").add(
  // Also sets the cookies of the new session and removes those of the trip, each by itself.
  HttpApiEndpoint.get("googleReturn", "/api/auth/callback/google", {
    query: CallbackQuerySchema,
    success: redirect,
  }),
  // Sets no cookies.
  HttpApiEndpoint.get("calendarReturn", "/api/v1/admin/calendar/callback", {
    query: CallbackQuerySchema,
    success: redirect,
  }),
);
