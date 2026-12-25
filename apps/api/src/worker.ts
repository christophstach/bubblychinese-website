import { warmUpRoutes } from "./http";
import { warmUpBindings } from "./runtime";
import { warmUpIdentity } from "./session";

// Building the routes and the sign-in takes about 25 ms. In the first request of each new instance
// that breaks the free plan's limit of 10 ms, but starting up has its own limit of a second.
// Cloudflare allows no network, timers or random values here.
warmUpBindings();
await warmUpRoutes();
await warmUpIdentity();

export { default } from "./index";
