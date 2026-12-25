// Addresses that Cloudflare always passes to the Worker, even if a file could answer.
export const WORKER_FIRST = {
  // The last one matches addresses with a slash at the end, which the Worker redirects permanently.
  public: ["/api/*", "/robots.txt", "/sitemap.xml", "/*/"],
  portal: ["/api/*", "/robots.txt"],
};
