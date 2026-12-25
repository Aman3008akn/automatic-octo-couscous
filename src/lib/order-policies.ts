export const ORDER_CANCEL_WINDOW_HOURS = 1;
export const ORDER_CANCEL_WINDOW_MS = ORDER_CANCEL_WINDOW_HOURS * 60 * 60 * 1000;

export const ORDER_RETURN_WINDOW_HOURS = 72;
export const ORDER_RETURN_WINDOW_MS = ORDER_RETURN_WINDOW_HOURS * 60 * 60 * 1000;

export const ORDER_DELIVERY_DAYS = 7;
export const ORDER_DELIVERY_MS = ORDER_DELIVERY_DAYS * 24 * 60 * 60 * 1000;

export const CUSTOMER_CARE_CONTACT = {
  email: "admindesk@cartygo.com",
  phones: ["+91 8826817677", "+91 8840108332"] as const,
  hours: "Monday – Sunday, 9:00 AM – 9:00 PM IST",
} as const;

export const CANCELLABLE_ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "FULFILLING",
] as const;

const TERMINAL_OR_INACTIVE_STATUSES = new Set([
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
]);

function toTimestamp(value?: string | Date | null): number | null {
  if (!value) return null;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Evaluate whether an order can be cancelled (only before shipping and within 1 hour of placing).
 */
export function getCancellationStatus(
  status: string,
  createdAt?: string | Date | null,
  nowMs: number = Date.now()
) {
  const statusAllows = (CANCELLABLE_ORDER_STATUSES as readonly string[]).includes(
    status
  );
  if (!statusAllows) {
    return {
      allowed: false,
      expired: false,
      blockedByStatus: true,
      expiresAt: null as Date | null,
      remainingMs: 0,
      reason: `Orders with status ${status.replace(/_/g, " ").toLowerCase()} cannot be cancelled.`,
    };
  }

  const createdMs = toTimestamp(createdAt);
  if (createdMs === null) {
    return {
      allowed: false,
      expired: true,
      blockedByStatus: false,
      expiresAt: null as Date | null,
      remainingMs: 0,
      reason: "Order creation time is unavailable.",
    };
  }

  const expiresAtMs = createdMs + ORDER_CANCEL_WINDOW_MS;
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const expired = nowMs > expiresAtMs;

  return {
    allowed: !expired,
    expired,
    blockedByStatus: false,
    expiresAt: new Date(expiresAtMs),
    remainingMs,
    reason: expired
      ? `The ${ORDER_CANCEL_WINDOW_HOURS}-hour cancellation window after order placement has closed.`
      : undefined,
  };
}

/**
 * Resolve exact delivery timestamp from status logs (falling back to updatedAt for legacy records).
 */
export function getDeliveredTimestamp(
  status: string,
  updatedAt?: string | Date | null,
  statusLog?: Array<{ toStatus: string; createdAt: string | Date }>
): Date | null {
  if (status !== "DELIVERED") return null;
  const deliveredEntry = statusLog?.find((entry) => entry.toStatus === "DELIVERED");
  if (deliveredEntry) {
    const ts = toTimestamp(deliveredEntry.createdAt);
    if (ts !== null) return new Date(ts);
  }
  const fallbackTs = toTimestamp(updatedAt);
  return fallbackTs !== null ? new Date(fallbackTs) : null;
}

/**
 * Evaluate 72-hour post-delivery eligibility for replacement or return requests.
 */
export function getReturnReplacementStatus(
  status: string,
  deliveredAt?: string | Date | null,
  latestRequest?: { status: string; type: string } | null,
  nowMs: number = Date.now()
) {
  if (status !== "DELIVERED") {
    return {
      eligible: false,
      expired: false,
      alreadyActive: false,
      expiresAt: null as Date | null,
      remainingMs: 0,
      reason: "Return and replacement can be requested only after delivery.",
    };
  }

  if (
    latestRequest &&
    ["REQUESTED", "APPROVED", "COMPLETED"].includes(latestRequest.status)
  ) {
    return {
      eligible: false,
      expired: false,
      alreadyActive: true,
      expiresAt: null as Date | null,
      remainingMs: 0,
      reason: `A ${latestRequest.type.toLowerCase()} request is already ${latestRequest.status.toLowerCase()}.`,
    };
  }

  const deliveredMs = toTimestamp(deliveredAt);
  if (deliveredMs === null) {
    return {
      eligible: false,
      expired: true,
      alreadyActive: false,
      expiresAt: null as Date | null,
      remainingMs: 0,
      reason: "Delivery timestamp could not be verified.",
    };
  }

  const expiresAtMs = deliveredMs + ORDER_RETURN_WINDOW_MS;
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const expired = nowMs > expiresAtMs;

  return {
    eligible: !expired,
    expired,
    alreadyActive: false,
    expiresAt: new Date(expiresAtMs),
    remainingMs,
    reason: expired
      ? `The ${ORDER_RETURN_WINDOW_HOURS}-hour return & replacement window after delivery has expired.`
      : undefined,
  };
}

/**
 * Compute 7-day delivery commitment date and delay status.
 */
export function getDeliverySchedule(
  status: string,
  createdAt: string | Date,
  expectedDeliveryAt?: string | Date | null,
  nowMs: number = Date.now()
) {
  const createdMs = toTimestamp(createdAt) ?? nowMs;
  const promisedMs =
    toTimestamp(expectedDeliveryAt) ?? createdMs + ORDER_DELIVERY_MS;
  const isTerminal = TERMINAL_OR_INACTIVE_STATUSES.has(status);
  const remainingMs = Math.max(0, promisedMs - nowMs);
  const isOverdue = !isTerminal && nowMs > promisedMs;
  const canReportDelay = !isTerminal;

  return {
    expectedDeliveryAt: new Date(promisedMs),
    isOverdue,
    canReportDelay,
    remainingMs,
    daysRemaining: Math.ceil(remainingMs / (24 * 60 * 60 * 1000)),
  };
}

export function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return "0m";
  const totalMinutes = Math.ceil(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}
