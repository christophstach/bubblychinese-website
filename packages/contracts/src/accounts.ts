import { Schema } from "effect";
import { PASSWORD_LENGTH, RETURN_PATH_MAX_LENGTH } from "./constants";

const PasswordSchema = Schema.String.check(
  Schema.isMinLength(PASSWORD_LENGTH.min),
  Schema.isMaxLength(PASSWORD_LENGTH.max),
);

// Phones often add a space after a suggested address.
const TypedEmailSchema = Schema.Trim.check(
  Schema.isMaxLength(254),
  Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
);

export const SignInSchema = Schema.Struct({
  email: TypedEmailSchema,
  password: Schema.String.check(Schema.isMaxLength(PASSWORD_LENGTH.max)),
});
export const NewPasswordSchema = Schema.Struct({ password: PasswordSchema });
export const EnrollPasswordSchema = Schema.Struct({
  password: PasswordSchema,
  // Administrator only. A student's name comes from the record Ines created.
  name: Schema.optionalKey(Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(100))),
});
export const RecoveryRequestSchema = Schema.Struct({ email: TypedEmailSchema });
export const RecoverySchema = Schema.Struct({
  token: Schema.String.check(Schema.isMaxLength(100)),
  password: PasswordSchema,
});
export const MethodSchema = Schema.Struct({ method: Schema.Literals(["google", "password"]) });
export const MethodsSchema = Schema.Struct({ google: Schema.Boolean, password: Schema.Boolean });
export type Methods = typeof MethodsSchema.Type;
// The next page must be Google's own and nothing else. The slash ends the name of the host.
export const GoogleUrlSchema = Schema.String.check(
  Schema.isPattern(/^https:\/\/accounts\.google\.com\//u),
);
export const GoogleStartSchema = Schema.Struct({ url: GoogleUrlSchema });
export const GoogleSignInSchema = Schema.Struct({
  next: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(RETURN_PATH_MAX_LENGTH))),
});
