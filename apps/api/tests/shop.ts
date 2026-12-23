import { OrderSummarySchema } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { academy } from "./academy";
import type { Fixture } from "./fixture";

const readOrders = Schema.decodeUnknownSync(Schema.Array(OrderSummarySchema));

export const BUYER = {
  name: "Lena Koch",
  email: "Lena@Example.test",
  packageId: "pack-10",
  method: "wise",
};
export const RECEIPT = {
  studentId: null,
  amountCents: 40_000,
  currency: "USD",
  method: "wise",
  receivedOn: "2027-01-04",
  startsOn: "2027-01-05",
};

export const buy = (
  f: Fixture,
  body: object = BUYER,
  {
    key = crypto.randomUUID(),
    source = crypto.randomUUID(),
  }: { key?: string; source?: string } = {},
) =>
  f.request(
    "/api/v1/guest/orders",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": key,
        "x-academy-source": source,
      },
      body: JSON.stringify(body),
    },
    "public",
  );

export async function shop() {
  const a = await academy();
  const list = async () => readOrders(await (await a.ines("/admin/orders")).json());
  const place = async (body?: object) => {
    const response = await buy(a.f, body);
    if (response.status !== 200) throw new Error("Order answered " + response.status);
    const [order] = await list();
    if (!order) throw new Error("The order is missing");
    return order;
  };
  const count = (table: string) => a.f.db.prepare("SELECT count(*) AS n FROM " + table).first("n");
  return { ...a, list, place, count };
}
