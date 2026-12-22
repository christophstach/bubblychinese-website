import type { Site } from "@bubblychinese/contracts";
import { privateResponse } from "@bubblychinese/site-api";
import { InvalidCaller } from "./boundary";
import { handler } from "./http";
export interface ApiEnv {
  STAGE: string;
  ORIGINS: Record<Site, string>;
}
export async function handle(request: Request, env: ApiEnv): Promise<Response> {
  try {
    return privateResponse(await handler(request, env));
  } catch (error) {
    return privateResponse(
      new Response(null, { status: error instanceof InvalidCaller ? 403 : 500 }),
    );
  }
}
export default { fetch: handle };
