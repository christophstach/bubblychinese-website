import type { Me, Portal } from "@bubblychinese/contracts";
import { buttonClasses } from "../components/buttonClasses";
import { createTask, Notice } from "../components/fields";
import { portalClient } from "@bubblychinese/portal/client";
import { go } from "@bubblychinese/portal/navigation";
import { createCached, usePageSeo, type PrivateState } from "@bubblychinese/portal";
import { Brand, SkipLink } from "./SignedOutPage";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onSettled, Show, type Accessor } from "solid-js";

export function Unavailable(props: {
  status: PrivateState<unknown>["status"];
  retry: () => Promise<void>;
}) {
  return (
    <Show
      when={props.status === "failed"}
      fallback={
        <div class="bc-skeleton" aria-busy="true">
          <span class="bc-visually-hidden">Loading…</span>
          <span />
          <span />
        </div>
      }
    >
      <Notice tone="problem">
        <p>We couldn’t load this. Check your connection and try again.</p>
        <button
          type="button"
          class={buttonClasses({ variant: "secondary", size: "sm" })}
          onClick={() => void props.retry()}
        >
          Try again
        </button>
      </Notice>
    </Show>
  );
}

const NAVIGATION: Record<Portal, { href: string; label: string }[]> = {
  members: [
    { href: "/", label: "Home" },
    { href: "/lessons", label: "Lessons" },
    { href: "/settings", label: "Settings" },
  ],
  admin: [
    { href: "/", label: "Today" },
    { href: "/students", label: "Students" },
    { href: "/lessons", label: "Lessons" },
    { href: "/orders", label: "Orders" },
    { href: "/hours", label: "Hours" },
    { href: "/settings", label: "Settings" },
  ],
};

interface SignedInPageProps {
  portal: Portal;
  title: string;
  path: string;
  // The page this one belongs to.
  back?: { id: string; href: string; label: string };
  // The main thing to do here, beside the title.
  action?: { id: string; href: string; label: string };
  children: (me: Accessor<Me>) => JSX.Element;
}

// Shows its content only while the API confirms the session.
export function SignedInPage(props: SignedInPageProps) {
  usePageSeo(props.title);
  // The API checks every other request by itself, so not every page has to ask again.
  const me = createCached(["me"], portalClient.me, { freshFor: 60_000 });
  // Somebody else can have signed in in another tab. Then nothing of the first person may stay.
  createEffect(
    () => me.value()?.userId,
    (id, before) => {
      if (id !== undefined && before !== undefined && id !== before) go(window.location.pathname);
    },
  );
  const [stillSignedIn, setStillSignedIn] = createSignal(false);
  const { busy, run } = createTask();
  // Covers a returning tab and pages restored by the back button. Without an answer the page stays,
  // because it can hold an open form. Every request it makes is checked by itself.
  const check = () => {
    if (me.status() === "ready") void me.reload();
  };
  onSettled(() => {
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  });
  // On a phone, the navigation can be wider than the page.
  let nav: HTMLElement | undefined;
  onSettled(() => {
    const current = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && current)
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  });
  const signOut = () =>
    run(async () => {
      me.clear();
      setStillSignedIn(false);
      const result = await portalClient.signOut();
      if (result.ok || result.failure === "Unauthenticated") go("/login");
      else setStillSignedIn(true);
    });
  return (
    <div class="bc-shell">
      <SkipLink />
      <header class="bc-portal-header">
        <div class="bc-container bc-portal-header__inner">
          <Brand />
          <nav
            aria-label="Main"
            class="bc-portal-nav"
            ref={(element) => {
              nav = element;
            }}
          >
            <For each={NAVIGATION[props.portal]}>
              {(item) => (
                <a
                  id={"nav-link-" + item.label.toLowerCase()}
                  href={item.href}
                  aria-current={item.href === props.path ? "page" : undefined}
                >
                  {item.label}
                </a>
              )}
            </For>
          </nav>
          <button
            id="sign-out"
            type="button"
            class="bc-portal-signout"
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
      </header>
      <main id="main-content" tabindex={-1} class="bc-main">
        <div class="bc-portal-head">
          <div class="bc-container bc-portal-head__inner">
            <Show when={props.back}>
              {(back) => (
                <a id={back().id} href={back().href} class="bc-text-button">
                  <span aria-hidden="true">←</span> {back().label}
                </a>
              )}
            </Show>
            <div class="bc-portal-head__row">
              <h1 class="bc-portal-title">{props.title}</h1>
              <Show when={props.action}>
                {(action) => (
                  <a id={action().id} href={action().href} class={buttonClasses()}>
                    {action().label}
                  </a>
                )}
              </Show>
            </div>
          </div>
        </div>
        <div class="bc-container bc-portal-main">
          <Show
            when={!stillSignedIn()}
            fallback={
              <Notice tone="problem">
                We couldn’t sign you out, so you may still be signed in. Press Sign out again.
              </Notice>
            }
          >
            <Show
              when={me.value()}
              fallback={<Unavailable status={me.status()} retry={me.refresh} />}
            >
              {(current) => props.children(current)}
            </Show>
          </Show>
        </div>
      </main>
    </div>
  );
}
