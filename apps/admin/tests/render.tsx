import { renderToString } from "@solidjs/web";
import App from "../src/app";
import Document from "../src/document";
import { createAppRouter } from "../src/router";

export async function renderPage(path: string): Promise<string> {
  const router = createAppRouter({ url: path });
  await router.load();
  return `<!doctype html>${renderToString(
    () => (
      <Document>
        <App router={router} />
      </Document>
    ),
    { noScripts: true },
  )}`;
}
