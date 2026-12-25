import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const PROBE = fileURLToPath(new URL("idProbe.tsx", import.meta.url));
const ROUTER = "<RouterProvider router={router} />";

// Adds the probe to the served site and to the app under test. Neither ships it.
export function idProbe(): Plugin {
  return {
    name: "test:id-probe",
    enforce: "pre",
    transform: {
      // Solid's own plugin must still find the markup to compile.
      order: "pre",
      handler(code, id) {
        if (!id.split("?")[0]?.endsWith("/src/app.tsx")) return null;
        if (!code.includes(ROUTER)) throw new Error("The app has no place for the probe");
        return (
          `import IdProbe from ${JSON.stringify(PROBE)};\n` +
          code.replace(ROUTER, `<>${ROUTER}<IdProbe /></>`)
        );
      },
    },
  };
}
