import { createMemo, createSignal, For } from "solid-js";
import { INTERACTIVE_SENTENCES, type InteractiveSentence, type WordToken } from "../data/content";

type ScriptMode = "traditional" | "simplified";

const FALLBACK_TOKEN: WordToken = {
  traditional: "中文",
  simplified: "中文",
  pinyin: "zhōngwén",
  meaning: "Chinese language",
  example: "我喜歡學習中文。",
};

const FALLBACK_SENTENCE: InteractiveSentence = INTERACTIVE_SENTENCES[0] ?? {
  id: "fallback",
  level: "Beginner",
  topic: "Mandarin",
  traditional: "我喜歡學習中文。",
  simplified: "我喜欢学习中文。",
  translation: "I love learning Chinese.",
  tokens: [FALLBACK_TOKEN],
};

export function InteractiveChinesePreview() {
  const [scriptMode, setScriptMode] = createSignal<ScriptMode>("traditional");
  const [sentenceId, setSentenceId] = createSignal<string>(FALLBACK_SENTENCE.id);
  const [selectedTokenIndex, setSelectedTokenIndex] = createSignal<number>(1);

  const activeSentence = createMemo<InteractiveSentence>(
    () => INTERACTIVE_SENTENCES.find((item) => item.id === sentenceId()) ?? FALLBACK_SENTENCE,
  );

  const activeToken = createMemo<WordToken>(() => {
    const tokens = activeSentence().tokens;
    const idx = selectedTokenIndex();
    return tokens[idx] ?? tokens[0] ?? FALLBACK_TOKEN;
  });

  const langCode = createMemo(() => (scriptMode() === "traditional" ? "zh-Hant" : "zh-Hans"));

  const handleSelectSentence = (id: string) => {
    setSentenceId(id);
    setSelectedTokenIndex(0);
  };

  return (
    <section
      aria-labelledby="interactive-preview-heading"
      class="warm-panel rounded-3xl p-6 sm:p-8"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p class="editorial-eyebrow">Interactive Preview</p>
          <h2
            id="interactive-preview-heading"
            class="mt-1 font-serif text-xl font-semibold text-ink"
          >
            Tap any word to explore
          </h2>
        </div>

        <fieldset
          aria-label="Chinese script toggle"
          class="m-0 inline-flex rounded-full border border-border bg-cream p-1"
        >
          <button
            id="script-toggle-traditional"
            type="button"
            aria-pressed={scriptMode() === "traditional" ? "true" : "false"}
            onClick={() => setScriptMode("traditional")}
            class={[
              "min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors duration-150",
              scriptMode() === "traditional"
                ? "bg-ink text-cream shadow-xs"
                : "text-ink-secondary hover:text-ink",
            ].join(" ")}
          >
            Traditional{" "}
            <span lang="zh-Hant" class="font-cjk">
              繁體
            </span>
          </button>
          <button
            id="script-toggle-simplified"
            type="button"
            aria-pressed={scriptMode() === "simplified" ? "true" : "false"}
            onClick={() => setScriptMode("simplified")}
            class={[
              "min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors duration-150",
              scriptMode() === "simplified"
                ? "bg-ink text-cream shadow-xs"
                : "text-ink-secondary hover:text-ink",
            ].join(" ")}
          >
            Simplified{" "}
            <span lang="zh-Hans" class="font-cjk">
              简体
            </span>
          </button>
        </fieldset>
      </div>

      <fieldset
        aria-label="Choose a sample sentence"
        class="m-0 mt-4 flex flex-wrap gap-2 border-0 p-0"
      >
        <For each={INTERACTIVE_SENTENCES}>
          {(sentence) => {
            const isSelected = () => sentence.id === activeSentence().id;
            return (
              <button
                id={`sentence-select-${sentence.id}`}
                type="button"
                aria-pressed={isSelected() ? "true" : "false"}
                onClick={() => handleSelectSentence(sentence.id)}
                class={[
                  "min-h-9 cursor-pointer rounded-full border px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors duration-150",
                  isSelected()
                    ? "border-caramel-dark bg-caramel-soft text-caramel-ink"
                    : "border-border bg-cream/70 text-ink-secondary hover:border-caramel/50 hover:text-ink",
                ].join(" ")}
              >
                {sentence.topic}
              </button>
            );
          }}
        </For>
      </fieldset>

      <div class="mt-6">
        <p class="font-sans text-xs font-semibold tracking-wide text-ink-muted">
          {activeSentence().level}
        </p>

        <div class="mt-3 flex flex-wrap items-center gap-2" aria-label="Tappable Chinese words">
          <For each={activeSentence().tokens}>
            {(token, index) => {
              const isSelected = () => index() === selectedTokenIndex();
              const glyph = () =>
                scriptMode() === "traditional" ? token.traditional : token.simplified;

              return (
                <button
                  id={`word-token-${activeSentence().id}-${index()}`}
                  type="button"
                  lang={langCode()}
                  aria-pressed={isSelected() ? "true" : "false"}
                  onClick={() => setSelectedTokenIndex(index())}
                  class={[
                    "font-cjk min-h-12 cursor-pointer rounded-2xl border px-4 py-2 text-2xl font-medium tracking-wide transition-all duration-150 sm:text-3xl",
                    isSelected()
                      ? "border-coral-dark bg-coral-soft text-ink shadow-xs -translate-y-0.5"
                      : "border-border bg-cream/60 text-ink hover:border-caramel/60 hover:bg-caramel-soft/45",
                  ].join(" ")}
                >
                  {glyph()}
                </button>
              );
            }}
          </For>
          <span
            lang={langCode()}
            class="font-cjk pl-0.5 text-2xl text-ink-muted sm:text-3xl"
            aria-hidden="true"
          >
            。
          </span>
        </div>

        <p class="mt-3 font-sans text-sm text-ink-secondary">“{activeSentence().translation}”</p>
      </div>

      <div aria-live="polite" class="mt-6 rounded-2xl border border-border bg-cream/85 px-5 py-4">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <div class="flex items-baseline gap-3">
            <span lang={langCode()} class="font-cjk text-2xl font-semibold text-ink">
              {scriptMode() === "traditional"
                ? activeToken().traditional
                : activeToken().simplified}
            </span>
            <span class="font-sans text-base font-semibold text-coral-ink">
              {activeToken().pinyin}
            </span>
          </div>
          <span class="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-caramel-dark">
            Word Breakdown
          </span>
        </div>

        <p class="mt-2 font-sans text-sm font-medium text-ink">{activeToken().meaning}</p>
        <p class="mt-2 border-t border-border/70 pt-2.5 font-sans text-xs leading-relaxed text-ink-secondary sm:text-sm">
          <span class="font-semibold text-ink">Example: </span>
          <span lang="zh-Hant" class="font-cjk">
            {activeToken().example}
          </span>
        </p>
      </div>
    </section>
  );
}
