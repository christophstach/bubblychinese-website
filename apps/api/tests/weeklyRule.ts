import type { Weekly } from "@bubblychinese/contracts";

export const rule = (change: Partial<Weekly> = {}): Weekly => ({
  weekdays: [2],
  time: "10:00",
  firstDay: "2027-03-16",
  end: { count: 4 },
  ...change,
});
