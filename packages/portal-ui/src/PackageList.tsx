import type { LessonPackage } from "@bubblychinese/contracts";
import type { JSX } from "@solidjs/web";
import { For, Repeat, Show } from "solid-js";

const longDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    Date.parse(day + "T00:00:00Z"),
  );
const lessons = (count: number) => count + (count === 1 ? " lesson" : " lessons");

// Lessons in packages that are over can no longer be booked.
export const usable = (packages: readonly LessonPackage[]): number =>
  packages.reduce((sum, entry) => sum + (entry.expired ? 0 : entry.available), 0);

// More pearls than this say less than the number beside them.
const MOST_PEARLS = 24;
function Pearls(props: { left: number; granted: number }) {
  const all = () => Math.max(props.left, props.granted);
  return (
    <Show when={all() <= MOST_PEARLS}>
      <span class="bc-pearls" aria-hidden="true">
        <Repeat count={all()}>
          {(index) => <span class={index < props.left ? "bc-pearls__left" : undefined} />}
        </Repeat>
      </span>
    </Show>
  );
}

export function PackageList(props: {
  packages: readonly LessonPackage[];
  children?: (entry: LessonPackage) => JSX.Element;
}) {
  return (
    <ul class="bc-package-list" aria-label="Packages">
      <For each={props.packages}>
        {(entry) => (
          <li class={entry.expired ? "bc-package-list__over" : undefined}>
            <strong>{lessons(entry.available)} left</strong>
            <Pearls left={entry.available} granted={entry.granted} />
            <p>
              {entry.expired ? "Expired after " : "Valid from " + longDate(entry.startsOn) + " to "}
              {longDate(entry.lastDay)}. Started with {lessons(entry.granted)}
              <Show when={entry.reference}>
                {(reference) => (
                  <>
                    , order <span class="bc-nowrap">{reference()}</span>
                  </>
                )}
              </Show>
              .
            </p>
            {props.children?.(entry)}
          </li>
        )}
      </For>
    </ul>
  );
}
