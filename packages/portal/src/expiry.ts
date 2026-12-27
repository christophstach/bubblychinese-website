import type { Expiring } from "@bubblychinese/contracts";

export const longDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    Date.parse(day + "T00:00:00Z"),
  );
export const lessons = (count: number) => count + (count === 1 ? " lesson" : " lessons");

export const expiryText = (lost: Pick<Expiring, "lessons" | "lastDay">): string =>
  `${lessons(lost.lessons)} ${lost.lessons === 1 ? "expires" : "expire"} on ${longDate(lost.lastDay)}.`;
