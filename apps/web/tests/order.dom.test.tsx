import { MIN_FILL_MS } from "@bubblychinese/contracts/constants";
import { OFFERS } from "@bubblychinese/contracts/offers";
import { FORM_CHECK_FIELD } from "@bubblychinese/ui";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OrderForm } from "../src/components/OrderForm";

const sent: { body: unknown; key: string | null }[] = [];
const readFilledMs = (body: unknown): number | undefined => {
  if (typeof body !== "object" || body === null || !("form" in body)) return undefined;
  const { form } = body;
  if (typeof form !== "object" || form === null || !("filledMs" in form)) return undefined;
  return typeof form.filledMs === "number" ? form.filledMs : undefined;
};
let answer: () => Promise<Response>;
const reply =
  (status: number, body: object = {}) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  answer = reply(200, { reference: "BCA-7K4M9Q" });
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
    expect([path, init.method]).toEqual(["/api/v1/guest/orders", "POST"]);
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    sent.push({
      body,
      key: new Headers(init.headers).get("idempotency-key"),
    });
    return answer();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
function show() {
  const offer = OFFERS[1];
  if (!offer) throw new Error("No package");
  const view = render(() => <OrderForm offer={offer} />);
  type("Your name", " Lena Koch ");
  type("Email", "lena@example.test ");
  return view;
}
const order = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Order 10 classes" }));
  await vi.advanceTimersByTimeAsync(MIN_FILL_MS);
};

test("an order names the package and method, and the page shows its reference", async () => {
  const { container } = show();
  const trap = container.querySelector<HTMLInputElement>(`input[name="${FORM_CHECK_FIELD}"]`);
  expect(trap).not.toBeNull();
  expect(trap).toHaveAttribute("tabindex", "-1");
  expect(trap).toHaveAttribute("autocomplete", "off");
  expect(trap?.closest(".bc-honeypot")).toHaveAttribute("aria-hidden", "true");
  fireEvent.click(screen.getByLabelText("Taiwanese bank transfer"));
  await order();
  const done = await screen.findByRole("status");
  // The page itself has the focus when nothing else does, and contains the message too.
  expect(document.activeElement).toHaveAttribute("id", "buy-done");
  expect(document.activeElement).toContainElement(done);
  expect(done).toHaveTextContent("BCA-7K4M9Q");
  expect(done).toHaveTextContent("lena@example.test");
  expect(done).toHaveTextContent("Taiwanese bank transfer");
  expect(sent.map((request) => request.body)).toEqual([
    {
      packageId: "pack-10",
      name: "Lena Koch",
      email: "lena@example.test",
      method: "bank",
      form: { website: "", filledMs: MIN_FILL_MS },
    },
  ]);
});

test("a fast order waits for the minimum fill time, and unmounting cancels it", async () => {
  const first = show();
  fireEvent.click(screen.getByRole("button", { name: "Order 10 classes" }));
  await vi.advanceTimersByTimeAsync(MIN_FILL_MS - 1);
  expect(sent).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toMatchObject({ form: { website: "", filledMs: MIN_FILL_MS } });
  first.unmount();

  const second = show();
  fireEvent.click(screen.getByRole("button", { name: "Order 10 classes" }));
  await vi.advanceTimersByTimeAsync(500);
  second.unmount();
  await vi.advanceTimersByTimeAsync(MIN_FILL_MS);
  expect(sent).toHaveLength(1);
});

test("a failed try keeps the form, and trying again can't order twice", async () => {
  show();
  answer = () => Promise.reject(new Error("offline"));
  await order();
  expect(await screen.findByRole("alert")).toHaveTextContent("won’t order twice");
  expect(screen.getByLabelText("Your name")).toHaveValue(" Lena Koch ");
  await vi.advanceTimersByTimeAsync(500);
  answer = reply(200, { reference: "BCA-7K4M9Q" });
  await order();
  await screen.findByRole("status");
  expect(sent[1]?.key).toBe(sent[0]?.key);
  expect(readFilledMs(sent[1]?.body)).toBeGreaterThan(readFilledMs(sent[0]?.body) ?? 0);
});

test("wrong details and too many orders are explained", async () => {
  show();
  answer = reply(400);
  await order();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Check your name and email");
  expect(alert.querySelector("a")).toHaveAttribute("href", "https://instagram.com/bubbly.chinese");
  answer = reply(429);
  type("Email", "other@example.test");
  await order();
  expect(await screen.findByText(/Wait ten minutes/u)).toBeVisible();
  expect(sent[1]?.key).not.toBe(sent[0]?.key);
});
