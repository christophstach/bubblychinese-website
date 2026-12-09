import { BobaMascot } from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";
import { SITE_META } from "../data/content";

export interface YouTubeFacadeProps {
  videoId?: string;
  title?: string;
  subtitle?: string;
  duration?: string;
  posterSrc?: string;
  posterAlt?: string;
  idPrefix?: string;
}

export function YouTubeFacade(props: YouTubeFacadeProps) {
  const [isPlaying, setIsPlaying] = createSignal(false);
  const title = () => props.title ?? "Meet Ines — How 1-on-1 Mandarin Classes Work";
  const subtitle = () =>
    props.subtitle ??
    "A warm introduction to Ines's teaching style, Taiwanese Mandarin nuances, and what your first 30-minute consultation feels like.";
  const duration = () => props.duration ?? "Intro Video · YouTube";
  const buttonId = () => `${props.idPrefix ?? "youtube-facade"}-play`;
  const hasPoster = () => Boolean(props.posterSrc);

  return (
    <div class="bc-panel bc-video">
      <Show
        when={props.videoId && isPlaying()}
        fallback={
          <div
            class={["bc-video__poster", hasPoster() ? "bc-video__poster--has-img" : undefined]
              .filter(Boolean)
              .join(" ")}
          >
            <Show when={props.posterSrc}>
              {(posterSrc) => (
                <>
                  <img
                    src={posterSrc()}
                    alt={props.posterAlt ?? ""}
                    width={640}
                    height={360}
                    loading="lazy"
                    decoding="async"
                    class="bc-video__poster-img"
                  />
                  <div class="bc-video__poster-scrim" aria-hidden="true" />
                </>
              )}
            </Show>

            <div class="bc-video__top">
              <span class="bc-eyebrow">{duration()}</span>
              <span class="bc-video__handle">{SITE_META.youtubeHandle}</span>
            </div>

            <div class="bc-video__content">
              <div class="bc-video__copy">
                <h3 class="bc-video__title">{title()}</h3>
                <p class="bc-video__subtitle">{subtitle()}</p>
              </div>
              <Show when={!hasPoster()}>
                <div class="bc-video__mascot">
                  <BobaMascot mood="waving" size={96} />
                </div>
              </Show>
            </div>

            <div class="bc-video__footer">
              <Show
                when={props.videoId}
                fallback={
                  <a
                    id={buttonId()}
                    href={SITE_META.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="bc-video__play-btn"
                  >
                    <span class="bc-video__play-circle">
                      <svg
                        class="bc-video__play-icon"
                        viewBox="0 0 16 16"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M4 3.2L13 8L4 12.8V3.2Z" />
                      </svg>
                    </span>
                    <span>Watch on YouTube</span>
                  </a>
                }
              >
                <button
                  id={buttonId()}
                  type="button"
                  aria-label={`Play video: ${title()}`}
                  onClick={() => setIsPlaying(true)}
                  class="bc-video__play-btn"
                >
                  <span class="bc-video__play-circle">
                    <svg
                      class="bc-video__play-icon"
                      viewBox="0 0 16 16"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M4 3.2L13 8L4 12.8V3.2Z" />
                    </svg>
                  </span>
                  <span>Play Video</span>
                </button>
              </Show>

              <span class="bc-video__meta">{SITE_META.teachingFormat}</span>
            </div>
          </div>
        }
      >
        <div class="bc-video__embed">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(props.videoId ?? "")}?autoplay=1&rel=0`}
            title={title()}
            class="bc-video__iframe"
            referrerpolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
          />
        </div>
      </Show>
    </div>
  );
}
