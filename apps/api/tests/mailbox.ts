import type { Portal } from "@bubblychinese/contracts";
import type { Message, SendMail } from "../src/mail";
import type { Fixture } from "./fixture";
import { cookiesOf, finishGoogle, startGoogle, type GooglePerson } from "./google";

export function mailbox() {
  const messages: (Message & { deliveryId: string })[] = [];
  const send: SendMail = (message, deliveryId) => {
    messages.push({ ...message, deliveryId });
    return Promise.resolve();
  };
  return { messages, send };
}

export const tokenIn = (message?: Message) =>
  /\/activate#(\S+)/u.exec(message?.text ?? "")?.[1] ?? "";

export async function openLink(f: Fixture, portal: Portal, token: string): Promise<string> {
  const response = await f.request(
    "/api/v1/invitations/exchange",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-academy-source": crypto.randomUUID() },
      body: JSON.stringify({ token }),
    },
    portal,
  );
  if (response.status !== 200) throw new Error("Link answered " + response.status);
  return cookiesOf(response).join("; ");
}

// Opens the link and starts the trip to Google, as the activation page does.
export async function begin(f: Fixture, portal: Portal, token: string) {
  const attempt = await openLink(f, portal, token);
  const { url, cookies } = await startGoogle(f, portal, attempt);
  return {
    url,
    attempt,
    cookies: [attempt, ...cookies],
    finish: (person: GooglePerson, sent = [attempt, ...cookies]) =>
      finishGoogle(f, portal, person, { url, cookies: sent }),
  };
}
