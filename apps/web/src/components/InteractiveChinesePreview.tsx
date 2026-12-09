import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { INTERACTIVE_SENTENCES, type InteractiveSentence, type WordToken } from "../data/content";

type ScriptMode = "traditional" | "simplified";

const FALLBACK_TOKEN: WordToken = {
  traditional: "中文",
  simplified: "中文",
  pinyin: "zhōngwén",
  meaning: "Chinese language",
  exampleTraditional: "我喜歡學習中文。",
  exampleSimplified: "我喜欢学习中文。",
  exampleTranslation: "I love learning Chinese.",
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
  const [canSpeak, setCanSpeak] = createSignal(false);
  const [isSpeaking, setIsSpeaking] = createSignal(false);

  createEffect(
    () => true,
    () => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return;
      }
      setCanSpeak(true);
      return () => {
        window.speechSynthesis.cancel();
      };
    },
  );

  const activeSentence = createMemo<InteractiveSentence>(
    () => INTERACTIVE_SENTENCES.find((item) => item.id === sentenceId()) ?? FALLBACK_SENTENCE,
  );

  const activeToken = createMemo<WordToken>(() => {
    const tokens = activeSentence().tokens;
    const idx = selectedTokenIndex();
    return tokens[idx] ?? tokens[0] ?? FALLBACK_TOKEN;
  });

  const langCode = createMemo(() => (scriptMode() === "traditional" ? "zh-Hant" : "zh-Hans"));
  const speechLang = createMemo(() => (scriptMode() === "traditional" ? "zh-TW" : "zh-CN"));

  const activeGlyph = createMemo(() =>
    scriptMode() === "traditional" ? activeToken().traditional : activeToken().simplified,
  );

  const activeExample = createMemo(() =>
    scriptMode() === "traditional"
      ? activeToken().exampleTraditional
      : activeToken().exampleSimplified,
  );

  const handleSelectSentence = (id: string) => {
    setSentenceId(id);
    setSelectedTokenIndex(0);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(activeGlyph());
    utterance.lang = speechLang();
    utterance.rate = 0.85;
    utterance.addEventListener("end", () => {
      setIsSpeaking(false);
    });
    utterance.addEventListener("error", () => {
      setIsSpeaking(false);
    });

    setIsSpeaking(true);
    synth.speak(utterance);
  };

  return (
    <section aria-labelledby="interactive-preview-heading" class="bc-panel bc-preview">
      <div class="bc-preview__header">
        <h2 id="interactive-preview-heading" class="bc-preview__title">
          Tap any word to explore
        </h2>

        <fieldset class="bc-preview__script-toggle">
          <legend class="sr-only">Chinese script toggle</legend>
          <button
            id="script-toggle-traditional"
            type="button"
            aria-pressed={scriptMode() === "traditional" ? "true" : "false"}
            onClick={() => {
              setScriptMode("traditional");
            }}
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
            onClick={() => {
              setScriptMode("simplified");
            }}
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

      <fieldset class="bc-preview__sentences">
        <legend class="sr-only">Choose a sample sentence</legend>
        <For each={INTERACTIVE_SENTENCES}>
          {(sentence) => {
            const isSelected = () => sentence.id === activeSentence().id;
            return (
              <button
                id={`sentence-select-${sentence.id}`}
                type="button"
                aria-pressed={isSelected() ? "true" : "false"}
                onClick={() => {
                  handleSelectSentence(sentence.id);
                }}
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

        <fieldset class="bc-preview__words">
          <legend class="sr-only">Tappable Chinese words</legend>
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
                  onClick={() => {
                    setSelectedTokenIndex(index());
                  }}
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
        </fieldset>

        <p class="bc-preview__translation">“{activeSentence().translation}”</p>
      </div>

      <div aria-live="polite" class="bc-preview__breakdown">
        <div class="bc-preview__breakdown-top">
          <div class="bc-preview__breakdown-word">
            <span lang={langCode()} class="bc-preview__breakdown-glyph">
              {activeGlyph()}
            </span>
            <span class="bc-preview__breakdown-pinyin">{activeToken().pinyin}</span>
          </div>
          <div class="bc-preview__breakdown-actions">
            <Show when={canSpeak()}>
              <button
                id="preview-listen-button"
                type="button"
                aria-label={`Pronounce ${activeGlyph()} (${activeToken().pinyin})`}
                onClick={handleSpeak}
                class="bc-preview__listen-btn"
              >
                <svg
                  class="bc-preview__listen-icon"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 6.25H5.5L9 3.25V12.75L5.5 9.75H3V6.25Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linejoin="round"
                  />
                  <path
                    d="M11.2 5.6C12 6.4 12 9.6 11.2 10.4M12.9 4C14.3 5.5 14.3 10.5 12.9 12"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                  />
                </svg>
                <span>{isSpeaking() ? "Playing…" : "Listen"}</span>
              </button>
            </Show>
          </div>
        </div>

        <p class="bc-preview__breakdown-meaning">{activeToken().meaning}</p>
        <p class="bc-preview__breakdown-example">
          <span class="bc-preview__breakdown-example-label">Example: </span>
          <span lang={langCode()} class="bc-font-cjk">
            {activeExample()}
          </span>{" "}
          <span>({activeToken().exampleTranslation})</span>
        </p>
      </div>
    </section>
  );
}
