import { warmUpAuth } from "./auth";
import { warmUpRoutes } from "./http";

// Building the routes and the sign-in takes about 25 ms. In the first request of each new instance
// that breaks the free plan's limit of 10 ms, but starting up has its own limit of a second.
// Cloudflare allows no network, timers or random values here.
await warmUpRoutes();
await warmUpAuth();

export { default } from "./index";
