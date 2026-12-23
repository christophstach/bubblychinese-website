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
