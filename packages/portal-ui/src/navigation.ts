import { safeReturnPath } from "@bubblychinese/contracts/constants";

// Always loads a new page, so nothing private stays in memory. For everything that begins or ends a
// session.
export function go(url: string): void {
  window.location.assign(url);
}

// Builds the sign-in address that returns to the current page afterwards, without any # fragment.
export function loginPath(
  location: Pick<Location, "pathname" | "search"> = window.location,
): string {
  const next = safeReturnPath(location.pathname + location.search);
  return next === null ? "/login" : "/login?next=" + encodeURIComponent(next);
}

// What the links need from the site's router.
interface Pages {
  open: (href: string) => void;
  preload: (path: string) => void;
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
    if (url) site.preload(url.pathname);
  };
  document.addEventListener("click", press);
  document.addEventListener("pointerover", near);
  return () => {
    pages = undefined;
    document.removeEventListener("click", press);
    document.removeEventListener("pointerover", near);
  };
}

interface Arrival {
  token: string | null;
  error: string | null;
  next: string | null;
}

// Reads what an email link or a trip to Google left in the address, then removes it while keeping a
// valid return path.
export function takeArrival(): Arrival {
  const { hash, search, pathname } = window.location;
  const token = hash.length > 1 ? hash.slice(1) : null;
  const params = new URLSearchParams(search);
  const error = params.get("error");
  const next = pathname === "/login" ? safeReturnPath(params.get("next")) : null;
  if (token !== null || error !== null) {
    const clean = next === null ? pathname : pathname + "?next=" + encodeURIComponent(next);
    window.history.replaceState(window.history.state, "", clean);
  }
  return { token, error, next };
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
