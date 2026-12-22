import { handler } from "./http";
export interface ApiEnv {
  STAGE: string;
}
export function handle(request: Request, _env: ApiEnv): Promise<Response> {
  return handler(request);
}
export default { fetch: handle };
