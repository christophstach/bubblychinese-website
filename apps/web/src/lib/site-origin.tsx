import { createContext, useContext, type ParentProps } from "solid-js";
import { getSiteOrigin } from "./env";

const SiteOriginContext = createContext<string | null>(null);

export interface SiteOriginProviderProps extends ParentProps {
  origin?: string | null | undefined;
}

export function SiteOriginProvider(props: SiteOriginProviderProps) {
  return <SiteOriginContext value={props.origin ?? null}>{props.children}</SiteOriginContext>;
}

export function useSiteOrigin(): string {
  const contextOrigin = useContext(SiteOriginContext);
  if (
    contextOrigin &&
    (contextOrigin.startsWith("https://") || contextOrigin.startsWith("http://"))
  ) {
    return contextOrigin.replace(/\/+$/u, "");
  }
  return getSiteOrigin();
}
