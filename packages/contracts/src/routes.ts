import type { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import type { AcademyApi } from "./api";
import type { Change } from "./constants";
import type { ApiErrors, StatusErrors } from "./errors";

// Types only, so a browser can check its requests against the API without loading Effect.
type Groups = typeof AcademyApi extends HttpApi.HttpApi<infer _Id, infer Group> ? Group : never;
type Endpoint = HttpApiGroup.Endpoints<Groups>;
type RouteOf<E> = E extends HttpApiEndpoint.Constraint & { method: string; path: string }
  ? `${E["method"]} ${E["path"]}`
  : never;

// Such as "GET /api/v1/admin/orders/:id".
export type Route = RouteOf<Endpoint>;
type EndpointFor<R extends Route, E = Endpoint> = E extends unknown
  ? RouteOf<E> extends R
    ? E
    : never
  : never;

// What a failure looks like on its way. Without a body, only the status tells what it is.
export type RouteFailure = (typeof ApiErrors | typeof StatusErrors)[number]["Encoded"];

type Part<Name extends string, Value> = [Value] extends [never]
  ? { [Key in Name]?: never }
  : { [Key in Name]: Value };
// Everything the endpoint asks for, and nothing else.
export type RouteInput<R extends Route> = Part<
  "params",
  HttpApiEndpoint.Params<EndpointFor<R>>["Type"]
> &
  Part<"query", HttpApiEndpoint.Query<EndpointFor<R>>["Type"]> &
  Part<"body", HttpApiEndpoint.Payload<EndpointFor<R>>["Type"]> &
  // For requests that change something, so a repeated one counts once.
  Part<"key", [HttpApiEndpoint.Headers<EndpointFor<R>>["Type"]] extends [never] ? never : string>;

// What the endpoint answers.
export type RouteOutput<R extends Route> =
  EndpointFor<R> extends infer E ? HttpApiEndpoint.Success<E>["Type"] : never;

// How a browser checks one route. The compiler compares each check with the types above.
export interface Check<R extends Route> {
  readonly input: (value: unknown) => value is RouteInput<R>;
  readonly output: (value: unknown) => value is RouteOutput<R>;
  readonly failure: (value: unknown) => value is RouteFailure;
  // Only for what the method and the key don't tell.
  readonly changes?: Change;
}
export type Checks<Known extends Route> = { readonly [R in Known]: Check<R> };
