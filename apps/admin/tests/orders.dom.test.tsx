import type { LessonPackage, Order } from "@bubblychinese/contracts";
import { visit } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readAmount } from "../src/components/money";
import { OrderDetail } from "../src/components/OrderDetail";
import { OrderList } from "../src/components/OrderList";
import { PackagePanel } from "../src/components/PackagePanel";
import { PaymentSettings } from "../src/components/PaymentSettings";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  visit: vi.fn(),
}));

const routes = new Map<string, () => Response>();
const requests: { route: string; body: unknown; key: string | null }[] = [];
const json = (body: unknown) => () => Response.json(body);
const status = (code: number) => () => new Response(null, { status: code });
const sent = (route: string) => requests.filter((request) => request.route === route);
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

const ORDER = "/api/v1/admin/orders/o-1";
const PACKAGES = "/api/v1/admin/students/s-lena/packages";
const CONFIRM = "Confirm payment and add 10 lessons";
const order: Order = {
  id: "o-1",
  reference: "BCA-7K4M9Q",
  name: "Lena Vogt",
  email: "lena@example.test",
  state: "pending",
  lessons: 10,
  weeks: 14,
  amountCents: 40_000,
  method: "wise",
  instructions: "Wise tag: @ines-test",
  createdAt: Date.UTC(2027, 0, 5),
  studentId: null,
  orderedBy: null,
  matches: [],
};
const academy = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" };
const lessons: LessonPackage = {
  id: "p-1",
  reference: "BCA-7K4M9Q",
  granted: 10,
  available: 7,
  startsOn: "2027-01-05",
  lastDay: "2027-04-12",
  expired: false,
};

beforeEach(() => {
  routes.clear();
  requests.length = 0;
  vi.mocked(visit).mockClear();
  routes.set("GET " + ORDER, json(order));
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const route = (init?.method ?? "GET") + " " + path;
    requests.push({
      route,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      key: new Headers(init?.headers).get("idempotency-key"),
    });
    return Promise.resolve(routes.get(route)?.() ?? new Response(null, { status: 500 }));
  });
});
afterEach(() => vi.unstubAllGlobals());

test("orders show who ordered what", async () => {
  const paid = { ...order, id: "o-2", name: "Bo", state: "paid" };
  routes.set("GET /api/v1/admin/orders", json([order, paid]));
  render(() => <OrderList />);
  expect(await screen.findByRole("link", { name: "Lena Vogt 10 classes, US$400" })).toHaveAttribute(
    "href",
    "/orders/o-1",
  );
  expect(screen.getByText("Waiting for payment")).toBeVisible();
  expect(screen.getByText("Paid")).toBeVisible();
});

test("the payment message has the amount, the reference and how to pay", async () => {
  const copied: string[] = [];
  const writeText = (text: string) => {
    copied.push(text);
    return Promise.resolve();
  };
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(() => <OrderDetail id="o-1" />);
  await press("Copy payment message");
  expect(await screen.findByText(/^Copied/u)).toBeVisible();
  for (const part of ["Lena Vogt", "US$400", "BCA-7K4M9Q", "Wise tag: @ines-test"])
    expect(copied[0]).toContain(part);
  expect(screen.getByLabelText("Message for lena@example.test")).toHaveValue(copied[0]);
});

test("without payment details the page leads to where Ines enters them", async () => {
  routes.set("GET " + ORDER, json({ ...order, instructions: "" }));
  render(() => <OrderDetail id="o-1" />);
  expect(await screen.findByRole("link", { name: "Enter your payment details" })).toHaveAttribute(
    "href",
    "/academy",
  );
  expect(screen.queryByRole("button", { name: "Copy payment message" })).toBeNull();
});

test("a double click confirms once and leads to the new student", async () => {
  routes.set("POST " + ORDER + "/confirm", json({ studentId: "s-lena" }));
  render(() => <OrderDetail id="o-1" />);
  await screen.findByRole("button", { name: CONFIRM });
  type("Amount received", "399,50");
  type("Received on", "2027-01-06");
  type("First day of the package", "2027-01-08");
  await press(CONFIRM);
  fireEvent.submit(screen.getByLabelText("Amount received"));
  await waitFor(() => {
    expect(visit).toHaveBeenCalledWith("/students/s-lena");
  });
  expect(sent("POST " + ORDER + "/confirm").map((request) => request.body)).toEqual([
    {
      studentId: null,
      amountCents: 39_950,
      currency: "USD",
      method: "wise",
      receivedOn: "2027-01-06",
      startsOn: "2027-01-08",
    },
  ]);
});

test("a repeated try after a lost answer uses the same key", async () => {
  routes.set("POST " + ORDER + "/confirm", status(503));
  render(() => <OrderDetail id="o-1" />);
  await press(CONFIRM);
  expect(await screen.findByRole("alert")).toBeVisible();
  routes.set("POST " + ORDER + "/confirm", json({ studentId: "s-lena" }));
  await press(CONFIRM);
  await waitFor(() => {
    expect(visit).toHaveBeenCalled();
  });
  const [first, second] = sent("POST " + ORDER + "/confirm");
  expect(first?.key).toBeTruthy();
  expect(second?.key).toBe(first?.key);
});

test("Ines must choose when the buyer may already be a student", async () => {
  const match = { id: "s-lena", name: "Lena V.", status: "active" };
  routes.set("GET " + ORDER, json({ ...order, matches: [match] }));
  routes.set("POST " + ORDER + "/confirm", json({ studentId: "s-lena" }));
  render(() => <OrderDetail id="o-1" />);
  await press(CONFIRM);
  expect(await screen.findByText("Choose who gets the lessons.")).toBeVisible();
  expect(sent("POST " + ORDER + "/confirm")).toEqual([]);
  fireEvent.click(screen.getByRole("radio", { name: /Lena V\./u }));
  await press(CONFIRM);
  await waitFor(() => {
    expect(sent("POST " + ORDER + "/confirm")[0]?.body).toMatchObject({ studentId: "s-lena" });
  });
});

test("an order from the portal goes to the student who placed it", async () => {
  const orderedBy = { id: "s-lena", name: "Lena V.", status: "active" };
  const other = { id: "s-other", name: "Lena’s sister", status: "active" };
  routes.set("GET " + ORDER, json({ ...order, orderedBy, matches: [orderedBy, other] }));
  routes.set("POST " + ORDER + "/confirm", json({ studentId: "s-lena" }));
  render(() => <OrderDetail id="o-1" />);
  await screen.findByText("Lena V.");
  expect(screen.queryByRole("radio", { name: /new student|sister/u })).toBeNull();
  const message = screen.getByLabelText("Message for lena@example.test");
  expect(message).toHaveDisplayValue(/add the lessons to your account/u);
  await press(CONFIRM);
  await waitFor(() => {
    expect(sent("POST " + ORDER + "/confirm")[0]?.body).toMatchObject({ studentId: "s-lena" });
  });
});

test("cancelling needs a reason and closes the order", async () => {
  routes.set("POST " + ORDER + "/cancel", () => {
    routes.set("GET " + ORDER, json({ ...order, state: "cancelled" }));
    return Response.json({ ...order, state: "cancelled" });
  });
  render(() => <OrderDetail id="o-1" />);
  await press("Cancel order…");
  type("Reason, for your records", "Changed their mind");
  await press("Cancel order");
  expect(await screen.findByText("Cancelled")).toBeVisible();
  expect(screen.queryByRole("button", { name: CONFIRM })).toBeNull();
  expect(sent("POST " + ORDER + "/cancel")[0]?.body).toEqual({ reason: "Changed their mind" });
});

test("payment details and timezone are saved together", async () => {
  const settings = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "Old bank" };
  routes.set("GET /api/v1/admin/academy", json(settings));
  routes.set("PATCH /api/v1/admin/academy", json(settings));
  render(() => <PaymentSettings />);
  expect(await screen.findByLabelText("Taiwanese bank transfer")).toHaveValue("Old bank");
  type("Wise", "Wise tag: @ines-test");
  await press("Save");
  expect(await screen.findByText("Saved.")).toBeVisible();
  expect(sent("PATCH /api/v1/admin/academy")[0]?.body).toEqual({
    ...settings,
    wise: "Wise tag: @ines-test",
  });
});

test("Ines corrects a package and sees the new balance", async () => {
  routes.set("GET " + PACKAGES, json([lessons]));
  routes.set("POST /api/v1/admin/packages/p-1/change", () => {
    routes.set("GET " + PACKAGES, json([{ ...lessons, available: 6 }]));
    return Response.json([{ ...lessons, available: 6 }]);
  });
  render(() => <PackagePanel studentId="s-lena" />);
  expect(await screen.findByText("7 lessons left")).toBeVisible();
  await press("Correct lessons or last day");
  await screen.findByLabelText("Last valid day");
  type("Add or take away lessons", "-1");
  type("Reason, for your records", "Lesson on 3 January");
  await press("Save lessons");
  expect(await screen.findByText("6 lessons left")).toBeVisible();
  expect(sent("POST /api/v1/admin/packages/p-1/change")[0]?.body).toEqual({
    lessons: -1,
    lastDay: "2027-04-12",
    reason: "Lesson on 3 January",
  });
});

test("a last day that leaves out booked lessons shows them in the teaching timezone", async () => {
  // Her device can be elsewhere. In Berlin, the second one is on the 16th.
  vi.stubEnv("TZ", "Europe/Berlin");
  const change = "POST /api/v1/admin/packages/p-1/change";
  const beyond = "GET /api/v1/admin/packages/p-1/lessons-beyond?lastDay=";
  routes.set("GET " + PACKAGES, json([lessons]));
  routes.set("GET /api/v1/admin/academy", json(academy));
  routes.set(change, status(409));
  routes.set(
    beyond + "2027-03-01",
    json([
      { id: "l-1", startsAt: Date.parse("2027-03-09T02:00Z") },
      { id: "l-2", startsAt: Date.parse("2027-03-16T17:30Z") },
    ]),
  );
  render(() => <PackagePanel studentId="s-lena" />);
  await press("Correct lessons or last day");
  await screen.findByLabelText("Last valid day");
  type("Last valid day", "2027-03-01");
  type("Reason, for your records", "Agreed");
  await press("Save lessons");
  const list = await screen.findByRole("list", { name: "Lessons in the way" });
  expect([...list.children].map((entry) => entry.textContent)).toEqual([
    "Tuesday 9 March 2027, 10:00",
    "Wednesday 17 March 2027, 01:30",
  ]);
  expect(screen.getByRole("alert")).toHaveTextContent(/Taipei time/u);
  expect(screen.getByRole("alert")).toHaveTextContent(/Move or cancel them first/u);
  // The balance can be the reason too.
  type("Last valid day", "2027-04-12");
  type("Add or take away lessons", "-9");
  await press("Save lessons");
  expect(await screen.findByText(/less than zero lessons/u)).toBeVisible();
  expect(screen.queryByRole("list", { name: "Lessons in the way" })).toBeNull();
  expect(requests.filter(({ route }) => route.startsWith(beyond))).toHaveLength(1);
  vi.unstubAllEnvs();
});

test("if Ines can't be shown which lessons are in the way, the text names both reasons", async () => {
  routes.set("GET " + PACKAGES, json([lessons]));
  routes.set("POST /api/v1/admin/packages/p-1/change", status(409));
  render(() => <PackagePanel studentId="s-lena" />);
  await press("Correct lessons or last day");
  await screen.findByLabelText("Last valid day");
  type("Last valid day", "2027-03-01");
  type("Reason, for your records", "Agreed");
  await press("Save lessons");
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/booked after that day/u);
  expect(alert).toHaveTextContent(/less than zero/u);
});

test("Ines enters the lessons a student already had", async () => {
  routes.set("GET " + PACKAGES, json([]));
  routes.set("POST " + PACKAGES, status(503));
  render(() => <PackagePanel studentId="s-lena" />);
  await press("Add lessons without an order");
  await screen.findByLabelText("Lessons left");
  type("Lessons left", "4");
  type("First day", "2027-01-05");
  type("Last valid day", "2027-03-01");
  type("Reason, for your records", "Bought in autumn");
  await press("Save lessons");
  expect(await screen.findByRole("alert")).toBeVisible();
  const added = { ...lessons, reference: null, granted: 4, available: 4 };
  routes.set("POST " + PACKAGES, json([added]));
  routes.set("GET " + PACKAGES, json([added]));
  await press("Save lessons");
  expect(await screen.findByText("4 lessons left")).toBeVisible();
  const [first, second] = sent("POST " + PACKAGES);
  expect(second).toEqual(first);
  expect(first?.body).toEqual({
    lessons: 4,
    startsOn: "2027-01-05",
    lastDay: "2027-03-01",
    reason: "Bought in autumn",
  });
});

test.each([
  ["400", 40_000],
  [" 400.5 ", 40_050],
  ["400,05", 40_005],
  ["1,000", null],
  ["-5", null],
  ["0", null],
  ["", null],
])("the amount %j is read safely", (text, cents) => {
  expect(readAmount(text)).toBe(cents);
});
