import { BobaMascot } from "@bubbly/ui";
import { createSignal, Show } from "solid-js";
import { SITE_META } from "../data/content";

export interface YouTubeFacadeProps {
  videoId?: string;
  title?: string;
  subtitle?: string;
  duration?: string;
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

  return (
    <div class="bc-panel bc-video">
      <Show
        when={props.videoId && isPlaying()}
        fallback={
          <div class="bc-video__poster">
            <div class="bc-video__top">
              <span class="bc-eyebrow">{duration()}</span>
              <span class="bc-video__handle">@bubbly.chinese</span>
            </div>

            <div class="bc-video__content">
              <div class="bc-video__copy">
                <h3 class="bc-video__title">{title()}</h3>
                <p class="bc-video__subtitle">{subtitle()}</p>
              </div>
              <div class="bc-video__mascot">
                <BobaMascot mood="waving" size={96} />
              </div>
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

              <span class="bc-video__meta">1-on-1 live classes on Zoom</span>
            </div>
          </div>
        }
      >
        <div class="bc-video__embed">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${props.videoId}?autoplay=1&rel=0`}
            title={title()}
            class="bc-video__iframe"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowfullscreen
          />
        </div>
      </Show>
    </div>
  );
}
