import type { OpenOrder } from "@bubblychinese/contracts";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BuyPackage } from "../src/components/BuyPackage";
import { OpenOrders } from "../src/components/OpenOrders";

const ORDERS = "/api/v1/member/orders";
const order: OpenOrder = {
  id: "o-1",
  reference: "BCA-7K4M9Q",
  lessons: 24,
  weeks: 16,
  amountCents: 84_000,
  method: "paypal",
  instructions: "PayPal: ines@example.test",
};
let open: () => Response;
let place: () => Response;
const sent: { body: unknown; key: string | null }[] = [];

beforeEach(() => {
  sent.length = 0;
  open = () => Response.json([]);
  place = () => Response.json(order);
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    expect(path).toBe(ORDERS);
    if (init?.method !== "POST") return Promise.resolve(open());
    sent.push({
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      key: new Headers(init.headers).get("idempotency-key"),
    });
    return Promise.resolve(place());
  });
});
afterEach(() => vi.unstubAllGlobals());

const press = () => fireEvent.click(screen.getByRole("button", { name: "Order this package" }));

test("a student chooses a package and sees at once how to pay", async () => {
  render(() => <BuyPackage />);
  expect(screen.getByText("$400 USD")).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: /^24 classes/u }));
  expect(await screen.findByText("$840 USD")).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "PayPal" }));
  press();
  expect(await screen.findByRole("status")).toHaveTextContent("Your order has arrived");
  expect(screen.getByText("BCA-7K4M9Q")).toBeVisible();
  expect(screen.getByText("PayPal: ines@example.test")).toBeVisible();
  expect(sent.map(({ body }) => body)).toEqual([{ packageId: "pack-24", method: "paypal" }]);
});

test("a second try after a lost answer can't order twice", async () => {
  place = () => new Response(null, { status: 503 });
  render(() => <BuyPackage />);
  press();
  expect(await screen.findByRole("alert")).toHaveTextContent("won’t order twice");
  place = () => Response.json(order);
  press();
  await screen.findByRole("status");
  expect(sent[0]?.key).toBeTruthy();
  expect(sent[1]).toEqual(sent[0]);
});

test("an open order stays visible, also before Ines entered how to pay", async () => {
  open = () => Response.json([{ ...order, instructions: "" }]);
  render(() => <OpenOrders />);
  expect(await screen.findByRole("heading", { name: "Waiting for your payment" })).toBeVisible();
  expect(screen.getByText("$840 USD")).toBeVisible();
  expect(screen.getByText("Ines will send you the details.")).toBeVisible();
});
