// Free of test-runner code, so the browser tests can use it too.
import { Schema } from "effect";

const decodeMeeting = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      topic: Schema.String,
      type: Schema.Finite,
      password: Schema.String,
      settings: Schema.Struct({
        waiting_room: Schema.Boolean,
        join_before_host: Schema.Boolean,
        use_pmi: Schema.Boolean,
      }),
    }),
  ),
);
type Meeting = ReturnType<typeof decodeMeeting> & { id: number; joinUrl: string };

export const ZOOM_ACCOUNT = {
  accountId: "zoom-test-account",
  clientId: "zoom-test-client",
  clientSecret: "zoom-test-secret",
};
const CREATE = "meeting:write:meeting:admin";
const REMOVE = "meeting:delete:meeting:admin";

interface ZoomRequest {
  method: string;
  url: string;
  authorization: string | null;
  body: string;
}
// A status answers without doing anything. The lost ones never answer, before or after doing it.
type Mishap = { status: number; code?: number } | "lost-before" | "lost-after";
type Step = "token" | "create" | "remove";

const TOKENS = "https://zoom.us/oauth/token";
const API = "https://api.zoom.us/v2/";

// Real answers can repeat account data, so tests can check that none of this gets through.
const failed = (status: number, code: number) =>
  Response.json({ code, message: "About " + ZOOM_ACCOUNT.accountId }, { status });
const refusedClient = () =>
  Response.json(
    { reason: "Invalid client_id or client_secret", error: "invalid_client" },
    { status: 400 },
  );
const lost = () => new DOMException("The operation timed out", "TimeoutError");

// One Zoom account with its app, kept in memory.
export class SimulatedZoom {
  readonly requests: ZoomRequest[] = [];
  // Every room that exists.
  readonly rooms = new Map<number, Meeting>();
  scopes = [CREATE, REMOVE];
  // Whether a token says what it is good for.
  tellsScopes = true;
  // The account's setting for passcodes in links.
  embedsPasscode = true;
  // Whether Zoom creates and deletes nothing at the moment.
  away = false;
  // Called with every request, so that a test can do something in between.
  arrived: (step: Step) => Promise<void> | void = () => {};

  private readonly mishaps: Record<Step, Mishap[]> = { token: [], create: [], remove: [] };
  private readonly tokens = new Set<string>();
  private active = true;
  private issued = 0;

  // Lets the next request of this kind go wrong. Several of these happen one after another.
  failNext(at: Step, mishap: Mishap): void {
    this.mishaps[at].push(mishap);
  }

  // Ends the access, as Ines does when she deactivates the app.
  revoke(): void {
    this.active = false;
    this.tokens.clear();
  }

  // The links of all rooms, the oldest first.
  links(): string[] {
    return [...this.rooms.values()].map(({ joinUrl }) => joinUrl);
  }

  // How many requests of each kind arrived.
  count(at: Step): number {
    return this.requests.filter((request) => this.stepOf(request) === at).length;
  }

  // Null when the request is not for Zoom.
  answer(request: ZoomRequest): Response | Promise<Response> | null {
    if (request.url !== TOKENS && !request.url.startsWith(API)) return null;
    return this.respond(request);
  }

  private stepOf({ url, method }: ZoomRequest): Step {
    if (url === TOKENS) return "token";
    return method === "DELETE" ? "remove" : "create";
  }

  private async respond(request: ZoomRequest): Promise<Response> {
    const step = this.stepOf(request);
    this.requests.push(request);
    await this.arrived(step);
    const mishap = this.mishaps[step].shift();
    if (typeof mishap === "object") return failed(mishap.status, mishap.code ?? 0);
    if (this.away && step !== "token") return failed(503, 0);
    if (mishap === "lost-before") throw lost();
    const response = this[step](request);
    if (mishap === "lost-after") throw lost();
    return response;
  }

  private token({ authorization, body }: ZoomRequest): Response {
    const { accountId, clientId, clientSecret } = ZOOM_ACCOUNT;
    const form = new URLSearchParams(body);
    if (
      !this.active ||
      authorization !== "Basic " + btoa(clientId + ":" + clientSecret) ||
      form.get("grant_type") !== "account_credentials" ||
      form.get("account_id") !== accountId
    )
      return refusedClient();
    this.issued += 1;
    const token = "zoom-access-" + this.issued;
    this.tokens.add(token);
    return Response.json({
      access_token: token,
      token_type: "bearer",
      expires_in: 3599,
      ...(this.tellsScopes ? { scope: this.scopes.join(" ") } : {}),
    });
  }

  private refusal({ authorization }: ZoomRequest, scope: string): Response | null {
    if (!this.tokens.has(authorization?.slice("Bearer ".length) ?? "")) return failed(401, 124);
    return this.scopes.includes(scope) ? null : failed(400, 4711);
  }

  private create(request: ZoomRequest): Response {
    const refusal = this.refusal(request, CREATE);
    if (refusal) return refusal;
    if (request.method !== "POST" || request.url !== API + "users/me/meetings")
      return failed(404, 1001);
    const meeting = decodeMeeting(request.body);
    this.issued += 1;
    // As long as real ones, which don't fit into 32 bits.
    const id = 97_763_643_000 + this.issued;
    const joinUrl =
      "https://us02web.zoom.us/j/" + id + (this.embedsPasscode ? "?pwd=encrypted" + id + ".1" : "");
    this.rooms.set(id, { ...meeting, id, joinUrl });
    return Response.json({ id, join_url: joinUrl, ...meeting }, { status: 201 });
  }

  private remove(request: ZoomRequest): Response {
    const refusal = this.refusal(request, REMOVE);
    if (refusal) return refusal;
    const id = Number(new URL(request.url).pathname.split("/").at(-1));
    return this.rooms.delete(id) ? new Response(null, { status: 204 }) : failed(404, 3001);
  }
}
