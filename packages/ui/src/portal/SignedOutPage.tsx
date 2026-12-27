import { BobaMascot, type BobaMood } from "../components/BobaMascot";
import { usePageSeo } from "@bubblychinese/portal";
import type { ParentProps } from "solid-js";

export const SkipLink = () => (
  <a id="skip-to-content" href="#main-content" class="bc-skip-link">
    Skip to main content
  </a>
);

export const Brand = () => (
  <a id="header-brand-link" href="/" class="bc-portal-brand">
    <span class="bc-portal-brand__avatar">
      <BobaMascot mood="waving" size={32} />
    </span>
    <span>Bubbly Chinese Academy</span>
  </a>
);

interface Phrase {
  hanzi: string;
  pinyin: string;
  meaning: string;
  mood: BobaMood;
}

// One short phrase for each moment, so even signing in teaches something.
export const PHRASES = {
  welcome: {
    hanzi: "歡迎回來",
    pinyin: "huānyíng huílái",
    meaning: "Welcome back",
    mood: "waving",
  },
  begin: { hanzi: "開始吧", pinyin: "kāishǐ ba", meaning: "Let’s begin", mood: "happy" },
  noWorries: { hanzi: "沒關係", pinyin: "méi guānxi", meaning: "No worries", mood: "curious" },
  almost: { hanzi: "快好了", pinyin: "kuài hǎo le", meaning: "Almost done", mood: "studying" },
  lost: { hanzi: "迷路了", pinyin: "mílù le", meaning: "I’m lost", mood: "curious" },
} satisfies Record<string, Phrase>;

export function SignedOutPage(props: ParentProps<{ title: string; phrase: Phrase }>) {
  usePageSeo(props.title);
  return (
    <div class="bc-shell bc-portal-entry">
      <SkipLink />
      <div class="bc-portal-entry__form">
        <header>
          <Brand />
        </header>
        <main id="main-content" tabindex={-1} class="bc-portal-entry__main">
          <h1 class="bc-portal-title">{props.title}</h1>
          {props.children}
        </main>
      </div>
      <aside class="bc-portal-entry__phrase" aria-label="A phrase to learn">
        <BobaMascot mood={props.phrase.mood} size={148} />
        <p class="bc-font-cjk bc-portal-entry__hanzi" lang="zh-Hant">
          {props.phrase.hanzi}
        </p>
        <p class="bc-portal-entry__pinyin" lang="zh-Latn-pinyin">
          {props.phrase.pinyin}
        </p>
        <p>{props.phrase.meaning}</p>
      </aside>
    </div>
  );
}
