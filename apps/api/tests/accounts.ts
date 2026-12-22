import type { Portal } from "@bubblychinese/contracts";
import type { Fixture } from "./fixture";
import { cookiesOf } from "./google";

export const PASSWORD = "correct horse battery";

export const postAuth = (
  f: Fixture,
  path: string,
  body: object,
  { portal = "members", cookie = "", source = crypto.randomUUID() }: PostOptions = {},
) =>
  f.request(
    "/api/auth" + path,
    {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-academy-source": source },
      body: JSON.stringify(body),
    },
    portal,
  );
interface PostOptions {
  portal?: Portal;
  cookie?: string;
  source?: string;
}

export const signIn = async (
  f: Fixture,
  email: string,
  password = PASSWORD,
  options?: PostOptions,
) => {
  const response = await postAuth(f, "/sign-in/email", { email, password }, options);
  return { status: response.status, cookie: cookiesOf(response).join("; ") };
};

export const meStatus = async (f: Fixture, cookie: string, portal: Portal = "members") =>
  (await f.request("/api/v1/me", { headers: { cookie } }, portal)).status;
