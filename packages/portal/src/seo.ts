import { useHead } from "@solidjs/web";

export function usePageSeo(title: string): void {
  useHead({ tag: "title", props: { children: title + " | Bubbly Chinese Academy" } });
  useHead({ tag: "meta", props: { name: "robots", content: "noindex, nofollow" } });
}
