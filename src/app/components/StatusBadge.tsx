import type { Status } from "../../shared/constants";

const COLORS: Record<Status, string> = {
  Lead: "blue",
  Invited: "orange",
  Complete: "aqua",
  "Send Invoice": "yellow",
  "Invoice Sent": "violet",
  "Payment Received": "good",
  Canceled: "critical",
};

export default function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge badge-${COLORS[status]}`}>{status}</span>;
}
