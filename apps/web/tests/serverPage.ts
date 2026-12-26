import { expect, inject } from "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    siteUrl: string;
  }
}

declare global {
  // The ID that idProbe.tsx made in the browser.
  var clientProbeId: string | undefined;
}

// Solid's own record of what the server sent.
interface HydrationState {
  r: { _assets?: Record<string, string> };
  modules?: Record<string, unknown>;
}
const isHydrationState = (value: object): value is HydrationState => "r" in value;

// Puts a page from the running site into the test document, up to the point where
// a browser would start the app. Both sites use it.
export async function showServerPage(path: string): Promise<void> {
  const response = await fetch(new URL(path, inject("siteUrl")));
  const policy = response.headers.get("content-security-policy") ?? "";
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const scripts = [...page.querySelectorAll("script")];

  // The browser blocks any script that lacks the nonce from the policy.
  const nonce = /'nonce-([^']+)'/u.exec(policy)?.[1];
  expect(nonce).toBeTruthy();
  expect(scripts.filter((script) => script.getAttribute("nonce") !== nonce)).toEqual([]);

  history.replaceState(null, "", path);
  document.replaceChild(document.adoptNode(page.documentElement), document.documentElement);
  for (const script of scripts) {
    // The router's scroll script removes itself and needs layout, which jsdom lacks.
    if (script.classList.contains("$tsr")) script.remove();
    // eslint-disable-next-line no-eval -- a browser would run the script here
    else if (!script.type) (0, eval)(script.text);
  }

  // The page names the route files it needs. A browser fetches them by address, which
  // Node cannot do, so load the same files through Vitest.
  const state = globalThis._$HY;
  if (!isHydrationState(state)) throw new Error("The page has no hydration script");
  const loaded = await Promise.all(
    Object.entries(state.r._assets ?? {}).map(async ([key, file]): Promise<[string, unknown]> => [
      key,
      await import(file),
    ]),
  );
  state.modules = Object.fromEntries(loaded);
}
