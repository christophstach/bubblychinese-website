import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { EmailSchema, IdempotencyHeaders, Reason } from "./directory";
import { ApiErrors } from "./errors";

export const InviteSchema = Schema.Struct({
  email: EmailSchema,
  contactIds: Schema.Array(Schema.String).check(Schema.isMaxLength(50)),
  reason: Reason,
});
export type Invite = typeof InviteSchema.Type;

export const InvitationStatusSchema = Schema.Struct({
  id: Schema.String,
  version: Schema.Number,
  email: Schema.String,
  expiresAt: Schema.Number,
  state: Schema.Literals(["open", "accepted", "expired", "revoked"]),
  delivery: Schema.Literals(["queued", "sent", "failed", "cancelled"]),
  contactIds: Schema.Array(Schema.String),
});
export type InvitationStatus = typeof InvitationStatusSchema.Type;

// The link is null when a repeated request finds an invitation made earlier.
export const IssuedInvitationSchema = Schema.Struct({
  ...InvitationStatusSchema.fields,
  link: Schema.NullOr(Schema.String),
});
export type IssuedInvitation = typeof IssuedInvitationSchema.Type;

export const ResetLinkSchema = Schema.Struct({ link: Schema.String, expiresAt: Schema.Number });
export type ResetLink = typeof ResetLinkSchema.Type;

export const ExchangeSchema = Schema.Struct({ email: Schema.String, expiresAt: Schema.Number });
export type Exchange = typeof ExchangeSchema.Type;

const id = Schema.Struct({ id: Schema.String });

export const InvitationGroup = HttpApiGroup.make("invitations").add(
  HttpApiEndpoint.get("invitationHistory", "/api/v1/admin/students/:id/invitations", {
    params: id,
    success: Schema.Array(InvitationStatusSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("invite", "/api/v1/admin/students/:id/invitations", {
    params: id,
    headers: IdempotencyHeaders,
    payload: InviteSchema,
    success: IssuedInvitationSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("revokeInvitation", "/api/v1/admin/invitations/:id/revoke", {
    params: id,
    headers: IdempotencyHeaders,
    payload: Schema.Struct({ reason: Reason }),
    success: HttpApiSchema.NoContent,
    error: ApiErrors,
  }),
  // Only for active students who already have a password.
  HttpApiEndpoint.post("resetLink", "/api/v1/admin/students/:id/reset-link", {
    params: id,
    success: ResetLinkSchema,
    error: ApiErrors,
  }),
  // Every unusable link gives the same NotFound answer.
  HttpApiEndpoint.post("exchange", "/api/v1/invitations/exchange", {
    payload: Schema.Struct({
      token: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(100)),
    }),
    success: ExchangeSchema,
    error: ApiErrors,
  }),
);
