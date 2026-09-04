import type { Status } from "../../shared/constants";

const COLORS: Record<Status, string> = {
  Lead: "gray",
  Invited: "blue",
  Complete: "teal",
  "Send Invoice": "amber",
  "Invoice Sent": "purple",
  "Payment Received": "green",
  Canceled: "red",
};

export default function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge badge-${COLORS[status]}`}>{status}</span>;
}
