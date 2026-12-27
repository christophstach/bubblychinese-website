import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
  type Request,
} from "@playwright/test";
import { pickFreeTime } from "../freeTime";
import { ORIGINS, required } from "./stage";

const ADDRESS = required("VISITOR_EMAIL");
const SITE = ORIGINS.public;
const BOOKINGS = "/api/v1/guest/bookings";
const HOUR_MS = 3_600_000;
// For a step that waits for Google.
const GOOGLE_MS = 60_000;
// Answers that say nothing was booked. After anything else, something may have been.
const REFUSALS = new Set([400, 403, 409, 429]);

interface Attempt {
  // The page's booking request, which can be sent again to get the same booking.
  sent?: { key: string; body: string };
  status?: number;
  // Opens the booking. It never goes into a message or a file.
  token?: string;
  cancelled: boolean;
}
let attempt: Attempt = { cancelled: false };

// The errors of Playwright can name the private link and the address, and this output is kept. At
// the limit the page is closed, which fails the pending call inside this function. With the limit of
// test.step, the call would go on and later report in its own words.
async function step(page: Page, name: string, limit: number, run: () => Promise<void>) {
  const timer = setTimeout(() => void page.close(), limit);
  try {
    await test.step(name, run);
  } catch {
    throw new Error(`The step "${name}" failed`);
  } finally {
    clearTimeout(timer);
  }
}

// A field of a parsed answer, which nobody has checked yet.
const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;

function tokenIn(answer: unknown): string | undefined {
  const link = field(answer, "link");
  if (typeof link !== "string") return undefined;
  const token = URL.parse(link)?.hash.slice(1) ?? "";
  return token === "" ? undefined : token;
}

const isBooking = (request: Request) =>
  request.method() === "POST" && new URL(request.url()).pathname === BOOKINGS;

// Keeps what the clean-up needs, from the first moment on.
function listen(page: Page) {
  page.on("request", (request) => {
    if (!isBooking(request)) return;
    const key = request.headers()["idempotency-key"];
    const body = request.postData();
    if (key !== undefined && body !== null) attempt.sent = { key, body };
  });
  page.on("response", async (response) => {
    if (!isBooking(response.request())) return;
    attempt.status = response.status();
    try {
      const token = tokenIn(await response.json());
      if (token !== undefined) attempt.token = token;
    } catch {
      // An answer that can't be read is like a missing one.
    }
  });
}

// Undefined: no answer. The API takes changes only from the site's own address.
async function send(
  request: APIRequestContext,
  path: string,
  data: string | object,
  key?: string,
): Promise<APIResponse | undefined> {
  try {
    return await request.post(SITE + path, {
      data,
      headers: {
        origin: SITE,
        "content-type": "application/json",
        ...(key === undefined ? {} : { "idempotency-key": key }),
      },
      timeout: 20_000,
    });
  } catch {
    return undefined;
  }
}

async function threeTimes<T>(run: () => Promise<T | undefined>): Promise<T | undefined> {
  for (let tries = 1; tries <= 3; tries += 1) {
    // oxlint-disable-next-line no-await-in-loop -- one try after the other
    const result = await run();
    if (result !== undefined) return result;
    // oxlint-disable-next-line no-await-in-loop -- gives Google a moment
    if (tries < 3) await pause(5000);
  }
  return undefined;
}

// Cancels the call that the request may have booked, and says whether it is certainly gone.
async function cancelCall(request: APIRequestContext, sent: NonNullable<Attempt["sent"]>) {
  let { token } = attempt;
  // Without an answer, the same request with the same key returns the same booking.
  token ??= await threeTimes(async () => {
    const answer = await send(request, BOOKINGS, sent.body, sent.key);
    if (answer && REFUSALS.has(answer.status())) return "";
    return answer?.ok() === true ? tokenIn(await answer.json()) : undefined;
  });
  // A refusal: the request has booked nothing.
  if (token === "") return true;
  if (token === undefined) return false;

  const key = randomUUID();
  await threeTimes(async () => {
    const data = { token, acceptLate: true };
    const answer = await send(request, "/api/v1/guest/booking/cancel", data, key);
    return answer?.ok() === true ? true : undefined;
  });
  // A cancelled booking can't be opened any more.
  const booking = await send(request, "/api/v1/guest/booking", { token });
  if (booking?.status() === 404) return true;
  return booking?.ok() === true && field(await booking.json(), "state") === "failed";
}

async function cancelLeftover(request: APIRequestContext) {
  const { sent, status, cancelled } = attempt;
  if (!sent || cancelled || (status !== undefined && REFUSALS.has(status))) return;
  const startsAt = field(JSON.parse(sent.body), "startsAt");
  const when = typeof startsAt === "number" ? new Date(startsAt).toISOString() : "an unknown time";
  let gone = false;
  try {
    gone = await cancelCall(request, sent);
  } catch {
    // Such an error could quote the answer with the private link.
  }
  if (!gone)
    throw new Error(
      `The call on ${when} may still be booked. Cancel it in the admin portal under Lessons.`,
    );
}

test.beforeEach(() => {
  attempt = { cancelled: false };
});
// Also runs after a failure and after the test's time is up, with a time limit of its own.
test.afterEach(async ({ request }) => {
  await cancelLeftover(request);
});

test("a visitor books a free call and cancels it", async ({ page, request }) => {
  listen(page);
  await step(page, "open the booking page", GOOGLE_MS, async () => {
    await page.goto(SITE + "/book/call");
    await expect(page.locator('input[id^="visit-day-"]').first()).toBeVisible();
  });

  // The first day on which cancelling is certainly still free.
  let minDay = "";
  await step(page, "read the booking rules", GOOGLE_MS, async () => {
    const answer = await request.get(SITE + "/api/v1/guest/terms", { timeout: 30_000 });
    const hours = field(await answer.json(), "cutoffHours");
    if (typeof hours !== "number") throw new TypeError("No cancellation period");
    minDay = new Date(Date.now() + (hours + 24) * HOUR_MS).toISOString().slice(0, 10);
  });

  await step(page, "find a free time after the free cancellation ends", GOOGLE_MS, async () => {
    await pickFreeTime(page, "visit", { minDay });
  });
  await step(page, "enter the name and address", 30_000, async () => {
    await page.getByLabel("Your name").fill("Automatic test");
    await page.getByLabel("Email").fill(ADDRESS);
  });
  await step(page, "book", GOOGLE_MS, async () => {
    await page.locator("#visit-submit").click();
    await page.waitForURL(/\/booking#.+/u);
  });
  await step(page, "read that it is booked", GOOGLE_MS, async () => {
    await expect(page.getByText(/Booked:/u)).toBeVisible({ timeout: GOOGLE_MS });
  });
  await step(page, "cancel", GOOGLE_MS, async () => {
    await page.locator("#booking-cancel").click();
    await page.locator("#cancel-submit").click();
    await expect(page.getByText(/is cancelled\./u)).toBeVisible({ timeout: GOOGLE_MS });
  });
  attempt.cancelled = true;
});
