import { OFFERS } from "@bubblychinese/contracts/offers";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OrderForm } from "../src/components/OrderForm";

const sent: { body: unknown; key: string | null }[] = [];
let answer: () => Promise<Response>;
const reply =
  (status: number, body: object = {}) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

beforeEach(() => {
  sent.length = 0;
  answer = reply(200, { reference: "BCA-7K4M9Q" });
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
    expect([path, init.method]).toEqual(["/api/v1/guest/orders", "POST"]);
    sent.push({
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      key: new Headers(init.headers).get("idempotency-key"),
    });
    return answer();
  });
});
afterEach(() => vi.unstubAllGlobals());

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
function show() {
  const offer = OFFERS[1];
  if (!offer) throw new Error("No package");
  render(() => <OrderForm offer={offer} />);
  type("Your name", " Lena Koch ");
  type("Email", "lena@example.test ");
}
const order = () => fireEvent.click(screen.getByRole("button", { name: "Order 10 classes" }));

test("an order names the package and method, and the page shows its reference", async () => {
  show();
  fireEvent.click(screen.getByLabelText("Taiwanese bank transfer"));
  order();
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent("BCA-7K4M9Q");
  expect(done).toHaveTextContent("lena@example.test");
  expect(done).toHaveTextContent("Taiwanese bank transfer");
  expect(sent.map((request) => request.body)).toEqual([
    { packageId: "pack-10", name: "Lena Koch", email: "lena@example.test", method: "bank" },
  ]);
});

test("a failed try keeps the form, and trying again can't order twice", async () => {
  show();
  answer = () => Promise.reject(new Error("offline"));
  order();
  expect(await screen.findByRole("alert")).toHaveTextContent("won’t order twice");
  expect(screen.getByLabelText("Your name")).toHaveValue(" Lena Koch ");
  answer = reply(200, { reference: "BCA-7K4M9Q" });
  order();
  await screen.findByRole("status");
  expect(sent[1]).toEqual(sent[0]);
});

test("wrong details and too many orders are explained", async () => {
  show();
  answer = reply(400);
  order();
  expect(await screen.findByRole("alert")).toHaveTextContent("Check your name and email");
  answer = reply(429);
  type("Email", "other@example.test");
  order();
  expect(await screen.findByText(/Wait ten minutes/u)).toBeVisible();
  expect(sent[1]?.key).not.toBe(sent[0]?.key);
});
