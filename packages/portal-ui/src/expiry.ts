import type { Expiring, LessonPackage } from "@bubblychinese/contracts";
import { lastAnnouncedDay } from "@bubblychinese/contracts/booking";

export const longDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    Date.parse(day + "T00:00:00Z"),
  );
export const lessons = (count: number) => count + (count === 1 ? " lesson" : " lessons");

type Lost = Pick<Expiring, "lessons" | "lastDay">;
export const expiryText = (lost: Lost): string =>
  `${lessons(lost.lessons)} ${lost.lessons === 1 ? "expires" : "expire"} on ${longDate(lost.lastDay)}.`;

// What a student loses soon, added up for each last day. The first to expire comes first.
export function expiringSoon(packages: readonly LessonPackage[], today: string): Lost[] {
  const until = lastAnnouncedDay(today);
  const byDay = new Map<string, number>();
  for (const { available, expired, lastDay } of packages)
    if (!expired && available > 0 && lastDay <= until)
      byDay.set(lastDay, (byDay.get(lastDay) ?? 0) + available);
  return Array.from(byDay, ([lastDay, count]) => ({ lastDay, lessons: count })).toSorted((a, b) =>
    a.lastDay.localeCompare(b.lastDay),
  );
}
