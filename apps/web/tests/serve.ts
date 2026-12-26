import { createServer } from "vite";
import type { TestProject } from "vitest/node";
import { idProbe } from "./idProbePlugin";

// Serves the site under test, so a test can hydrate exactly what a browser receives.
export default async function setup(project: TestProject) {
  const server = await createServer({
    root: project.config.root,
    logLevel: "error",
    plugins: [idProbe()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error("The site did not start");
  project.provide("siteUrl", url);
  return () => {
    // The tests leave connections open, and closing would wait for them.
    if (server.httpServer && "closeAllConnections" in server.httpServer)
      server.httpServer.closeAllConnections();
    return server.close();
  };
}
