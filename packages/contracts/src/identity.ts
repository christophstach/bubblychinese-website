import { Schema } from "effect";
import { HttpApi, HttpApiGroup, HttpApiEndpoint } from "effect/http-api";
import { ApiErrors } from "./errors";

const portal = Schema.Literals(["members", "admin"]);
export type Site = "public" | typeof portal.Type;
export type Portal = Exclude<Site, "public">;
const role = Schema.Literals(["member", "teacher", "admin"]);
export type Role = typeof role.Type;
const profile = Schema.Struct({
  userId: Schema.String,
  portal,
  roles: Schema.mutable(Schema.Array(role)),
  studentId: Schema.NullOr(Schema.String),
  teacherId: Schema.NullOr(Schema.String),
});
export const MeSchema = Schema.Record(Schema.String, Schema.Unknown)
  .check(
    Schema.makeFilter((value) =>
      Object.keys(value).every((key) => Object.hasOwn(profile.fields, key)),
    ),
  )
  .pipe(Schema.decodeTo(profile));
export type Me = typeof profile.Type;

export const AcademyApi = HttpApi.make("academy").add(
  HttpApiGroup.make("identity").add(
    HttpApiEndpoint.get("me", "/api/v1/me", { success: MeSchema, error: ApiErrors }),
  ),
);
