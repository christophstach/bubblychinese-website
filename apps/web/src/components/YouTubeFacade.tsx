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
    <div class="warm-panel overflow-hidden rounded-3xl">
      <Show
        when={props.videoId && isPlaying()}
        fallback={
          <div class="relative flex aspect-video flex-col justify-between bg-gradient-to-br from-cream-muted via-caramel-soft/80 to-surface p-6 sm:p-8">
            <div class="flex items-center justify-between gap-3">
              <span class="editorial-eyebrow">{duration()}</span>
              <span class="rounded-full border border-border bg-surface/90 px-3 py-1 font-sans text-xs font-semibold text-ink">
                @bubbly.chinese
              </span>
            </div>

            <div class="my-4 flex items-center justify-between gap-6">
              <div class="max-w-md">
                <h3 class="font-serif text-2xl font-semibold leading-snug text-ink sm:text-3xl">
                  {title()}
                </h3>
                <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
                  {subtitle()}
                </p>
              </div>
              <div class="hidden shrink-0 sm:block">
                <BobaMascot mood="waving" size={96} />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-4 border-t border-border/80 pt-4">
              <Show
                when={props.videoId}
                fallback={
                  <a
                    id={buttonId()}
                    href={SITE_META.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="group inline-flex min-h-11 items-center gap-3 rounded-full bg-coral-dark px-5 py-2.5 font-sans text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-coral-hover"
                  >
                    <span class="flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
                      <svg
                        class="ml-0.5 h-3.5 w-3.5"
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
                  class="group inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-full bg-coral-dark px-5 py-2.5 font-sans text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-coral-hover"
                >
                  <span class="flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
                    <svg
                      class="ml-0.5 h-3.5 w-3.5"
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

              <span class="font-sans text-xs font-medium text-ink-secondary">
                1-on-1 live classes on Zoom
              </span>
            </div>
          </div>
        }
      >
        <div class="aspect-video w-full bg-ink">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${props.videoId}?autoplay=1&rel=0`}
            title={title()}
            class="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowfullscreen
          />
        </div>
      </Show>
    </div>
  );
}
