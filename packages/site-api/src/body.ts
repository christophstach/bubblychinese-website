import type { FailureTag, Site } from "@bubblychinese/contracts";
import { FAILURE_STATUS, MAX_BODY_BYTES } from "@bubblychinese/contracts/constants";
import { privateResponse } from "./headers";

type Bytes = Uint8Array<ArrayBuffer>;

function join(chunks: readonly Bytes[], size: number): Bytes {
  const [first] = chunks;
  // Most bodies arrive in one piece and need no copy.
  if (first !== undefined && chunks.length === 1) return first;
  const whole = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.byteLength;
  }
  return whole;
}

// Reads a request completely, or only until it is larger than its site allows.
export async function readBody(
  { body, headers }: Request,
  site: Site,
): Promise<Bytes | null | "too-large"> {
  if (body === null) return null;
  const max = MAX_BODY_BYTES[site];
  if (Number(headers.get("content-length")) > max) {
    await body.cancel();
    return "too-large";
  }
  // Counted as well, because the length may be missing or wrong.
  const reader = body.getReader();
  const chunks: Bytes[] = [];
  let size = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- one piece after the other
    const { done, value } = await reader.read();
    if (done) return join(chunks, size);
    size += value.byteLength;
    if (size > max) {
      // oxlint-disable-next-line no-await-in-loop -- ends here
      await reader.cancel();
      return "too-large";
    }
    chunks.push(value);
  }
}

// The same answer as a failure inside the API. Signing in answers with the status alone.
export function refusal(request: Request, tag: FailureTag): Response {
  const status = FAILURE_STATUS[tag];
  return privateResponse(
    new URL(request.url).pathname.startsWith("/api/auth/")
      ? new Response(null, { status })
      : Response.json({ _tag: tag, requestId: crypto.randomUUID() }, { status }),
  );
}
