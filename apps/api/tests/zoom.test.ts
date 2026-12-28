import { ZoomLinkSchema, ZoomStatusSchema } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { accessWith, zoomClient } from "../src/zoom/client";
import { academy } from "./academy";
import { connectZoom, zoomAccount } from "./google";
import { captureLogs } from "./logs";
import { ZOOM_ACCOUNT, type SimulatedZoom } from "./zoomRooms";

const readStatus = Schema.decodeUnknownSync(ZoomStatusSchema);
const readLink = Schema.decodeUnknownSync(ZoomLinkSchema);
const NONE = { state: "none", accountId: null, rooms: "shared" };
const LINKED = { state: "connected", accountId: ZOOM_ACCOUNT.accountId, rooms: "shared" };

const client = (change: Partial<typeof ZOOM_ACCOUNT> = {}) =>
  zoomClient(() => accessWith({ ...ZOOM_ACCOUNT, ...change }));

test("a room has a passcode in its link, a waiting room and no name of anybody", async () => {
  const zoom = zoomAccount();
  const rooms = client();
  await rooms.create("call");
  await rooms.create("trial");
  const { meetingId, joinUrl } = await rooms.create("lesson");
  expect([...zoom.rooms.values()].map(({ topic }) => topic)).toEqual([
    "Free call",
    "Trial lesson",
    "Chinese lesson",
  ]);
  expect(joinUrl).toContain("?pwd=");
  const room = zoom.rooms.get(meetingId);
  expect(room).toMatchObject({
    type: 3,
    settings: { waiting_room: true, join_before_host: false, use_pmi: false },
  });
  const passwords = [...zoom.rooms.values()].map(({ password }) => password);
  expect(new Set(passwords).size).toBe(3);
  for (const password of passwords) expect(password).toMatch(/^[a-z][A-Z]\d-[a-zA-Z\d]{6}$/u);
  // One token serves them all.
  expect(zoom.count("token")).toBe(1);

  await rooms.remove(meetingId);
  expect(zoom.rooms.has(meetingId)).toBe(false);
  // Zoom doesn't know it any more, which is just as good.
  await rooms.remove(meetingId);
});

test.each<[string, (zoom: SimulatedZoom) => void, string]>([
  [
    "the app is not active",
    (zoom) => {
      zoom.revoke();
    },
    "disconnected",
  ],
  [
    "the app may not create meetings",
    (zoom) => {
      zoom.scopes.shift();
    },
    "disconnected",
  ],
  [
    "a token doesn't tell that it may not create meetings",
    (zoom) => {
      zoom.scopes.shift();
      zoom.tellsScopes = false;
    },
    "disconnected",
  ],
  [
    "Zoom refuses the room",
    (zoom) => {
      zoom.failNext("create", { status: 400, code: 300 });
    },
    "refused",
  ],
  [
    "Zoom wants a pause",
    (zoom) => {
      zoom.failNext("create", { status: 429 });
    },
    "unclear",
  ],
  [
    "a token is refused with a rate limit",
    (zoom) => {
      zoom.failNext("token", { status: 429 });
    },
    "unclear",
  ],
  [
    "Zoom is down",
    (zoom) => {
      zoom.failNext("create", { status: 503 });
    },
    "unclear",
  ],
  [
    "Zoom gives no token",
    (zoom) => {
      zoom.failNext("token", { status: 500 });
    },
    "unclear",
  ],
  [
    "the answer is lost",
    (zoom) => {
      zoom.failNext("create", "lost-after");
    },
    "unclear",
  ],
  [
    "nothing answers",
    (zoom) => {
      zoom.failNext("token", "lost-before");
    },
    "unclear",
  ],
])("when %s, the failure says what to do", async (_, prepare, kind) => {
  const zoom = zoomAccount();
  prepare(zoom);
  const failure: unknown = await client()
    .create("lesson")
    .catch((error: unknown) => error);
  expect(failure).toMatchObject({ name: "ZoomError", kind });
  expect(String(failure)).not.toContain(ZOOM_ACCOUNT.accountId);
});

test("wrong values are refused, and the next call asks again", async () => {
  zoomAccount();
  await expect(client({ clientSecret: "wrong" }).authorize()).rejects.toMatchObject({
    kind: "disconnected",
    code: "credentials",
  });
  const zoom = zoomAccount();
  zoom.failNext("token", { status: 503 });
  const rooms = client();
  await expect(rooms.authorize()).rejects.toMatchObject({ kind: "unclear" });
  await rooms.authorize();
});

async function linking() {
  const logs = captureLogs();
  const a = await academy();
  const zoom = zoomAccount();
  const link = (change: Partial<typeof ZOOM_ACCOUNT> = {}) =>
    a.ines("/admin/zoom/link", "POST", { ...ZOOM_ACCOUNT, ...change });
  return {
    ...a,
    logs,
    zoom,
    link,
    linked: async (change?: Partial<typeof ZOOM_ACCOUNT>) =>
      readLink(await (await link(change)).json()),
    status: async () => readStatus(await (await a.ines("/admin/zoom")).json()),
    choose: (rooms: string) => a.ines("/admin/zoom", "PATCH", { rooms }),
    unlink: () => a.ines("/admin/zoom/unlink", "POST"),
    row: () => a.f.db.prepare("SELECT * FROM zoom_connection").first(),
  };
}

test("Ines links her account, which alone changes nothing, and no test room stays", async () => {
  const c = await linking();
  expect(await c.status()).toEqual(NONE);
  // Copied values often bring a space along.
  expect(await c.linked({ accountId: ` ${ZOOM_ACCOUNT.accountId} ` })).toEqual({
    problem: null,
    zoom: LINKED,
  });
  expect(await c.status()).toEqual(LINKED);
  expect([c.zoom.count("create"), c.zoom.rooms.size]).toEqual([1, 0]);
  const { results } = await c.f.db.prepare("SELECT action,target FROM audit").all();
  expect(results).toEqual([{ action: "zoom.link", target: "zoom" }]);
});

test.each<[string, (zoom: SimulatedZoom) => void, string]>([
  [
    "refused values",
    (zoom) => {
      zoom.revoke();
    },
    "credentials",
  ],
  [
    "no permission to create",
    (zoom) => {
      zoom.scopes.shift();
    },
    "create-permission",
  ],
  [
    "no permission to delete",
    (zoom) => {
      zoom.scopes.pop();
    },
    "delete-permission",
  ],
  [
    "links without a passcode",
    (zoom) => {
      zoom.embedsPasscode = false;
    },
    "passcode",
  ],
  [
    "a room that Zoom refuses",
    (zoom) => {
      zoom.failNext("create", { status: 400, code: 300 });
    },
    "room",
  ],
])("with %s nothing is saved, and Ines learns why", async (_, prepare, problem) => {
  const c = await linking();
  prepare(c.zoom);
  expect(await c.linked()).toEqual({ problem, zoom: NONE });
  expect(await c.row()).toBeNull();
  expect(c.zoom.rooms.size).toBe(0);
});

test("a failed attempt keeps the account that is linked, and an outage says nothing about it", async () => {
  const c = await linking();
  await c.linked();
  expect(await c.linked({ clientSecret: "wrong" })).toEqual({
    problem: "credentials",
    zoom: LINKED,
  });
  c.zoom.failNext("token", { status: 503 });
  expect((await c.link()).status).toBe(503);
  expect(await c.status()).toEqual(LINKED);
});

test("the client secret is stored encrypted and appears in no answer and no log", async () => {
  const c = await linking();
  const answer = await (await c.link()).text();
  const status = await (await c.ines("/admin/zoom")).text();
  c.zoom.failNext("create", "lost-before");
  await c.link();
  c.zoom.revoke();
  const refused = await (await c.link()).text();
  const tables = await Promise.all(
    ["zoom_connection", "audit", "operations"].map(
      async (table) => (await c.f.db.prepare("SELECT * FROM " + table).all()).results,
    ),
  );
  const everything = [answer, status, refused, JSON.stringify(tables), c.logs.written()].join("\n");
  expect(c.logs.operations()).toEqual(["ZoomConnection.link"]);
  expect(everything).not.toContain(ZOOM_ACCOUNT.clientSecret);
  expect(answer + status + refused).not.toContain(ZOOM_ACCOUNT.clientId);
});

test("students can neither read, link, choose nor unlink", async () => {
  const c = await linking();
  await c.linked();
  const answers = await Promise.all([
    c.mei("/admin/zoom"),
    c.mei("/admin/zoom/link", "POST", ZOOM_ACCOUNT),
    c.mei("/admin/zoom", "PATCH", { rooms: "own" }),
    c.mei("/admin/zoom/unlink", "POST"),
  ]);
  expect(answers.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
  expect(await c.status()).toEqual(LINKED);
});

test("own rooms need a working account", async () => {
  const c = await linking();
  expect((await c.choose("own")).status).toBe(409);
  // What is chosen already may be chosen again.
  expect(readStatus(await (await c.choose("shared")).json())).toEqual(NONE);
  await c.linked();
  expect(readStatus(await (await c.choose("own")).json())).toEqual({ ...LINKED, rooms: "own" });
  await c.choose("shared");
  expect(await c.status()).toEqual(LINKED);

  // Zoom is only away for a moment.
  c.zoom.failNext("token", { status: 503 });
  expect((await c.choose("own")).status).toBe(503);
  expect(await c.status()).toEqual(LINKED);
  // Nobody has noticed yet that the access has ended.
  c.zoom.revoke();
  expect((await c.choose("own")).status).toBe(409);
  expect(await c.status()).toEqual({ ...LINKED, state: "disconnected" });
  expect((await c.choose("own")).status).toBe(409);
});

test("linking again keeps the choice, and unlinking returns to the shared link", async () => {
  const c = await linking();
  await connectZoom(c.f);
  await c.f.db.prepare("UPDATE zoom_connection SET state='disconnected'").run();
  const own = { ...LINKED, rooms: "own" };
  expect(await c.status()).toEqual({ ...own, state: "disconnected" });
  expect(await c.linked()).toEqual({ problem: null, zoom: own });
  expect(readStatus(await (await c.unlink()).json())).toEqual(NONE);
  expect(await c.row()).toBeNull();
  expect((await c.unlink()).status).toBe(200);
  const actions = await c.f.db.prepare("SELECT action FROM audit").all();
  expect(actions.results).toEqual([{ action: "zoom.link" }, { action: "zoom.unlink" }]);
});
