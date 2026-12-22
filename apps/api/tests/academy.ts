import type { Portal } from "@bubblychinese/contracts";
import { onTestFinished } from "vitest";
import { fixture } from "./fixture";
import { signInWithGoogle } from "./google";

export async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  await Promise.all(["mei", "ines", "li"].map((id) => f.seedUser(id)));
  await Promise.all(["mei", "ines", "li"].map((id) => f.seedGoogle(id)));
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
    const { cookie } = await signInWithGoogle(f, portal, { id });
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
