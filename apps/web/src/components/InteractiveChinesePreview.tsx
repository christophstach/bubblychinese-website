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
    <section aria-labelledby="interactive-preview-heading" class="bc-panel bc-preview">
      <div class="bc-preview__header">
        <div>
          <p class="bc-eyebrow">Interactive Preview</p>
          <h2 id="interactive-preview-heading" class="bc-preview__title">
            Tap any word to explore
          </h2>
        </div>

        <fieldset aria-label="Chinese script toggle" class="bc-preview__script-toggle">
          <button
            id="script-toggle-traditional"
            type="button"
            aria-pressed={scriptMode() === "traditional" ? "true" : "false"}
            onClick={() => setScriptMode("traditional")}
            class={[
              "bc-preview__script-btn",
              scriptMode() === "traditional" ? "bc-preview__script-btn--active" : undefined,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            Traditional{" "}
            <span lang="zh-Hant" class="bc-font-cjk">
              繁體
            </span>
          </button>
          <button
            id="script-toggle-simplified"
            type="button"
            aria-pressed={scriptMode() === "simplified" ? "true" : "false"}
            onClick={() => setScriptMode("simplified")}
            class={[
              "bc-preview__script-btn",
              scriptMode() === "simplified" ? "bc-preview__script-btn--active" : undefined,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            Simplified{" "}
            <span lang="zh-Hans" class="bc-font-cjk">
              简体
            </span>
          </button>
        </fieldset>
      </div>

      <fieldset aria-label="Choose a sample sentence" class="bc-preview__sentences">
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
                  "bc-preview__sentence-btn",
                  isSelected() ? "bc-preview__sentence-btn--active" : undefined,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {sentence.topic}
              </button>
            );
          }}
        </For>
      </fieldset>

      <div class="bc-preview__body">
        <p class="bc-preview__level">{activeSentence().level}</p>

        <div class="bc-preview__words" aria-label="Tappable Chinese words">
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
                    "bc-preview__word-btn",
                    isSelected() ? "bc-preview__word-btn--active" : undefined,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {glyph()}
                </button>
              );
            }}
          </For>
          <span lang={langCode()} class="bc-preview__period" aria-hidden="true">
            。
          </span>
        </div>

        <p class="bc-preview__translation">“{activeSentence().translation}”</p>
      </div>

      <div aria-live="polite" class="bc-preview__breakdown">
        <div class="bc-preview__breakdown-top">
          <div class="bc-preview__breakdown-word">
            <span lang={langCode()} class="bc-preview__breakdown-glyph">
              {scriptMode() === "traditional"
                ? activeToken().traditional
                : activeToken().simplified}
            </span>
            <span class="bc-preview__breakdown-pinyin">{activeToken().pinyin}</span>
          </div>
          <span class="bc-preview__breakdown-label">Word Breakdown</span>
        </div>

        <p class="bc-preview__breakdown-meaning">{activeToken().meaning}</p>
        <p class="bc-preview__breakdown-example">
          <span class="bc-preview__breakdown-example-label">Example: </span>
          <span lang="zh-Hant" class="bc-font-cjk">
            {activeToken().example}
          </span>
        </p>
      </div>
    </section>
  );
}
