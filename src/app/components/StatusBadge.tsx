export const STATUS_COLORS: Record<string, string> = {
  Lead: "blue",
  Invited: "orange",
  Complete: "aqua",
  "Invoice Sent": "violet",
  "Payment Received": "good",
  Canceled: "critical",
  "Billing not complete": "orange",
  "Billing complete": "good",
};

export default function StatusBadge({ status }: { status: string }) {
  return <span className={`badge badge-${STATUS_COLORS[status] ?? "blue"}`}>{status}</span>;
}
