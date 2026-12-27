// The pages that are the same for every visitor. The build writes each one as a file, and the
// sitemap lists the indexed ones.
export const PUBLIC_PAGES = [
  { path: "/", indexed: true },
  { path: "/classes", indexed: true },
  { path: "/pricing", indexed: true },
  { path: "/about", indexed: true },
  { path: "/imprint", indexed: false },
  { path: "/privacy", indexed: false },
];
