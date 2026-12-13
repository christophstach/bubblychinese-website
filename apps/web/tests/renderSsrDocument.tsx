import { renderToString } from "@solidjs/web";
import App from "../src/app";
import Document from "../src/document";
import { createAppRouter } from "../src/router";

export async function renderSsrDocument(routePath: string, origin: string): Promise<string> {
  const router = createAppRouter({ url: routePath });
  await router.load();
  const markup = renderToString(
    () => (
      <Document>
        <App router={router} origin={origin} />
      </Document>
    ),
    { noScripts: true },
  );
  return markup.startsWith("<!doctype") ? markup : `<!doctype html>${markup}`;
}
