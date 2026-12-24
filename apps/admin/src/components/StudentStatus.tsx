import type { Student } from "@bubblychinese/contracts";
import { Badge, type BadgeTone } from "@bubblychinese/ui";

const STATUS: Record<Student["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "No account yet", tone: "mango" },
  active: { label: "Active", tone: "matcha" },
  suspended: { label: "Suspended", tone: "coral" },
};

export const StudentStatus = (props: { status: Student["status"] }) => (
  <Badge tone={STATUS[props.status].tone}>{STATUS[props.status].label}</Badge>
);

// Helps to find a name in a list. The name itself stands beside it.
export const Initial = (props: { name: string }) => (
  <span class="bc-person__initial" aria-hidden="true">
    {String.fromCodePoint(props.name.trim().codePointAt(0) ?? 32).toUpperCase()}
  </span>
);
