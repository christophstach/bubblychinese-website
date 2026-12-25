import { BookedVisitSchema, type Site } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { DAY, office } from "./classroom";

export const FORM = { website: "", filledMs: 2000 };
export const CALL = {
  kind: "call",
  name: "Lena Koch",
  email: "Lena@Example.test",
  goals: null,
  timezone: "Europe/Berlin",
  form: FORM,
};
export const TRIAL = { ...CALL, kind: "trial", method: "wise" };

export interface Send {
  key?: string;
  source?: string;
  site?: Site;
}
const decodeBooked = Schema.decodeUnknownSync(BookedVisitSchema);
export const readBooked = async (answer: Response) => decodeBooked(await answer.json());

// The classroom from the website, with the way in for visitors.
export async function website() {
  const c = await office();
  const { f } = c;
  const post = (
    path: string,
    body: object,
    { key = crypto.randomUUID(), source = crypto.randomUUID(), site = "public" }: Send = {},
  ) =>
    f.request(
      "/api/v1/guest" + path,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": key,
          "x-academy-source": source,
        },
        body: JSON.stringify(body),
      },
      site,
    );
  const read = (path: string, source: string = crypto.randomUUID()) =>
    f.request("/api/v1/guest" + path, { headers: { "x-academy-source": source } }, "public");
  const book = (startsAt: number, change: object = {}, send?: Send) =>
    post("/bookings", { ...CALL, startsAt, ...change }, send);
  const booked = async (startsAt: number, change?: object) => {
    const answer = await book(startsAt, change);
    if (answer.status !== 200) throw new Error("Booking answered " + answer.status);
    const { link, state } = await readBooked(answer);
    const token = link.slice(link.indexOf("#") + 1);
    return { link, token, state, id: token.slice(0, token.indexOf(".")), startsAt };
  };
  return {
    ...c,
    guest: post,
    read,
    book,
    booked,
    // What the private link shows.
    show: (token: string, send?: Send) => post("/booking", { token }, send),
    shown: async (token: string): Promise<unknown> => (await post("/booking", { token })).json(),
    moveIt: (token: string, startsAt: number, send?: Send) =>
      post("/booking/move", { token, startsAt }, send),
    cancelIt: (token: string, acceptLate = false, send?: Send) =>
      post("/booking/cancel", { token, acceptLate }, send),
    pastWindow: (startsAt: number) => c.until(startsAt - DAY + 1),
    used: () => c.rows("SELECT email_key,kind,lesson_id FROM introductions ORDER BY rowid"),
    // Every row of every table, except the counters that limit requests.
    everything: async () => {
      const tables = await c.rows(
        `SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB '_cf*'
         AND name NOT GLOB 'sqlite*' AND name<>'rate_limits' ORDER BY name`,
      );
      return Promise.all(
        tables.map(async ({ name }) => [name, await c.rows(`SELECT * FROM "${String(name)}"`)]),
      );
    },
  };
}
export type Website = Awaited<ReturnType<typeof website>>;

// An answer without the number that is different in every one.
export async function plain(answer: Response) {
  const text = (await answer.text()).replace(/"requestId":"[\w-]+"/u, '"requestId":""');
  return { status: answer.status, text, headers: JSON.stringify([...answer.headers]) };
}

export const sorted = async (requests: number, next: (index: number) => Promise<Response>) => {
  const answers = [];
  for (let index = 0; index < requests; index += 1)
    // oxlint-disable-next-line no-await-in-loop -- in the order in which they are counted
    answers.push((await next(index)).status);
  return answers;
};
