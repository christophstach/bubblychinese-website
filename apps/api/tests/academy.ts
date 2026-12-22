import type { Portal } from "@bubblychinese/contracts";
import { onTestFinished } from "vitest";
import { fixture } from "./fixture";

const password = "correct horse battery";

export async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  await Promise.all(["mei", "ines", "li"].map((id) => f.seedUser(id)));
  await Promise.all(["mei", "ines", "li"].map((id) => f.seedPassword(id, password)));
  await f.seedStudent("s-mei", "mei");
  await f.seedStudent("s-tom");
  await Promise.all([
    f.seedRole("mei", "member"),
    f.seedRole("ines", "admin"),
    f.seedRole("ines", "teacher"),
    f.seedRole("li", "teacher"),
    f.seedTeacher("t-ines", "ines"),
    f.seedTeacher("t-li", "li"),
  ]);
  const signIn = async (id: string, portal: Portal) => {
    const response = await f.request(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-academy-source": id },
        body: JSON.stringify({ email: id + "@example.test", password }),
      },
      portal,
    );
    const cookie = response.headers.getSetCookie().join("").split(";", 1).join("");
    return (path: string, method = "GET", body?: unknown, key: string = crypto.randomUUID()) =>
      f.request(
        "/api/v1" + path,
        {
          method,
          headers: { cookie, "content-type": "application/json", "idempotency-key": key },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
        portal,
      );
  };
  const [mei, ines, li] = await Promise.all([
    signIn("mei", "members"),
    signIn("ines", "admin"),
    signIn("li", "admin"),
  ]);
  return { f, mei, ines, li };
}
