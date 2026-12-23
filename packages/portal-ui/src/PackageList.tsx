import type { LessonPackage } from "@bubblychinese/contracts";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";

const longDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    Date.parse(day + "T00:00:00Z"),
  );
const lessons = (count: number) => count + (count === 1 ? " lesson" : " lessons");

// Lessons in packages that are over can no longer be booked.
export const usable = (packages: readonly LessonPackage[]): number =>
  packages.reduce((sum, entry) => sum + (entry.expired ? 0 : entry.available), 0);

export function PackageList(props: {
  packages: readonly LessonPackage[];
  children?: (entry: LessonPackage) => JSX.Element;
}) {
  return (
    <ul class="bc-package-list" aria-label="Packages">
      <For each={props.packages}>
        {(entry) => (
          <li>
            <strong>{lessons(entry.available)} left</strong>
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
