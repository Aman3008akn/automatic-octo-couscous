import { clsx } from "clsx";

const styles: Record<string, string> = {
  DRAFT: "bg-navy-50 text-navy-600 border border-line",
  PENDING_REVIEW: "bg-amber-400/20 text-amber-600 border border-amber-400/30",
  INFO_REQUESTED: "bg-amber-400/20 text-amber-600 border border-amber-400/30",
  CHANGES_REQUESTED: "bg-amber-400/20 text-amber-600 border border-amber-400/30",
  APPROVED: "bg-success/15 text-success border border-success/25",
  REJECTED: "bg-danger/15 text-danger border border-danger/25",
  SUSPENDED: "bg-danger/15 text-danger border border-danger/25",
  UNPUBLISHED: "bg-navy-50 text-navy-600 border border-line",

  // Order statuses
  PENDING_PAYMENT: "bg-amber-400/15 text-amber-600 border border-amber-400/30",
  PAID: "bg-navy-50 text-navy-600 border border-navy-200",
  FULFILLING: "bg-navy-100 text-navy-900 border border-navy-200",
  SHIPPED: "bg-blue-50 text-blue-700 border border-blue-200",
  DELIVERED: "bg-success/15 text-success border border-success/25",
  CANCELLED: "bg-danger/15 text-danger border border-danger/25",
  REFUNDED: "bg-navy-50 text-navy-600 border border-line",
};

const labels: Record<string, string> = {
  PENDING_REVIEW: "Pending review",
  INFO_REQUESTED: "Info requested",
  CHANGES_REQUESTED: "Changes requested",
  PENDING_PAYMENT: "Order placed",
  PAID: "Paid",
  FULFILLING: "Preparing order",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

/** Status labels stay in plain, consistent language — never raw enum values. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-tight",
        styles[status] ?? "bg-navy-50 text-navy-600 border border-line"
      )}
    >
      {labels[status] ?? status.replace(/_/g, " ").toLowerCase()}
    </span>
  );
}
