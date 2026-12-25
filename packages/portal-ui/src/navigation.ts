// Always loads a new page, so nothing private stays in memory. For everything that begins or ends a
// session.
export function go(url: string): void {
  window.location.assign(url);
}

// What the links need from the site's router.
interface Pages {
  open: (href: string) => void;
  prepare: (path: string) => void;
}
let pages: Pages | undefined;

// Opens another page of the portal and keeps what is known already.
export function visit(href: string): void {
  if (pages) pages.open(href);
  else go(href);
}

// These begin or end a session, so they always load anew.
const ENTRIES = new Set(["/login", "/activate", "/recover", "/reset"]);
const isInside = ({ origin, pathname }: URL | Location) =>
  origin === window.location.origin && !ENTRIES.has(pathname) && !pathname.startsWith("/api/");

// The page a link leads to, if it can open without loading anew. A link to the page that is open
// already loads it anew, as people expect.
function pageBehind(event: Event): URL | undefined {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || link.target !== "" || link.hasAttribute("download")) return undefined;
  const url = URL.parse(link.href);
  const { location } = window;
  return url && url.hash === "" && url.href !== location.href && isInside(url) && isInside(location)
    ? url
    : undefined;
}

// Lets the portal's ordinary links open their page without loading everything anew.
export function followLinks(site: Pages): () => void {
  pages = site;
  const press = (event: MouseEvent) => {
    const isPlain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    if (event.defaultPrevented || event.button !== 0 || !isPlain) return;
    const url = pageBehind(event);
    if (!url) return;
    event.preventDefault();
    site.open(url.pathname + url.search);
  };
  const near = (event: Event) => {
    const url = pageBehind(event);
    if (url) site.prepare(url.pathname);
  };
  document.addEventListener("click", press);
  document.addEventListener("pointerover", near);
  return () => {
    pages = undefined;
    document.removeEventListener("click", press);
    document.removeEventListener("pointerover", near);
  };
}

export interface Arrival {
  token: string | null;
  error: string | null;
}

// Reads what an email link or a trip to Google left in the address, then removes it.
export function takeArrival(): Arrival {
  const { hash, search, pathname } = window.location;
  const token = hash.length > 1 ? hash.slice(1) : null;
  const error = new URLSearchParams(search).get("error");
  if (token !== null || error !== null)
    window.history.replaceState(window.history.state, "", pathname);
  return { token, error };
}

function reload(): void {
  window.location.reload();
}

// A new link opened in the same tab changes only the part after #, which loads nothing by itself.
export function loadNewLinks(): () => void {
  window.addEventListener("hashchange", reload);
  return () => {
    window.removeEventListener("hashchange", reload);
  };
}
