import { renderToString } from "@solidjs/web";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";
import serverRenderSetup from "../src/server/render-setup";

async function headingOf(path: string) {
  const request = new Request("https://site.example.test" + path);
  const response = { status: 200, headers: new Headers() };
  const Page = await serverRenderSetup({ request, response, locals: {} }, () => null);
  if (!Page) throw new Error("The page is missing");
  const html = renderToString(() => <Page />, { noScripts: true });
  return new JSDOM(html).window.document.querySelector("h1")?.textContent;
}

test("requests at the same time never share a history", async () => {
  const paths = ["/pricing", "/about"];
  const alone = [await headingOf("/pricing"), await headingOf("/about")];
  expect(alone[0]).toBeTruthy();
  expect(alone[0]).not.toBe(alone[1]);
  expect(await Promise.all(paths.map((path) => headingOf(path)))).toEqual(alone);
});
