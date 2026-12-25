import {
  CANCELLABLE_ORDER_STATUSES,
  formatRemainingDuration,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
} from "@/lib/order-policies";

export {
  CANCELLABLE_ORDER_STATUSES,
  formatRemainingDuration,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
};

export function isOrderCancellable(
  status: string,
  createdAt?: string | Date | null
): boolean {
  return getCancellationStatus(status, createdAt).allowed;
}

export function formatOrderINR(cents: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function formatOrderDate(
  value?: string | Date | null,
  withTime = false
): string | null {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export type OrderShippingAddress = {
  customerName?: string;
  email?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
};
