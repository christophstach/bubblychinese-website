import { expect, test } from "vitest";
import { sorted, website } from "./visitors";

test("one IPv6 network has one limit, for signing in and invitations too", async () => {
  const c = await website();
  const ask = (path: string, body: object) => (index: number) =>
    c.f.request(
      path,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-academy-source": "2001:db8::" + (index + 1).toString(16),
        },
        body: JSON.stringify(body),
      },
      "members",
    );
  const exchange = await sorted(11, ask("/api/v1/invitations/exchange", { token: "x".repeat(43) }));
  expect(exchange.slice(9)).toEqual([exchange[0], 429]);
  expect(exchange[0]).not.toBe(429);
  const signIn = await sorted(11, (index) =>
    ask("/api/auth/sign-in/email", { email: index + "@example.test", password: "x".repeat(12) })(
      index,
    ),
  );
  expect(signIn.slice(9)).toEqual([signIn[0], 429]);
  expect(signIn[0]).not.toBe(429);
});
