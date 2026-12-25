import { describe, expect, it } from "vitest";
import {
  ORDER_CANCEL_WINDOW_MS,
  ORDER_DELIVERY_MS,
  ORDER_RETURN_WINDOW_MS,
  formatRemainingDuration,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
} from "../src/lib/order-policies";

describe("order policies", () => {
  const baseTime = new Date("2026-12-25T10:00:00.000Z").getTime();

  describe("1-hour cancellation window", () => {
    it("allows cancellation within 1 hour for non-shipped orders", () => {
      const check = getCancellationStatus(
        "PENDING_PAYMENT",
        new Date(baseTime),
        baseTime + 59 * 60 * 1000
      );
      expect(check.allowed).toBe(true);
      expect(check.expired).toBe(false);
      expect(check.remainingMs).toBe(60 * 1000);
    });

    it("blocks cancellation after 1 hour has passed", () => {
      const check = getCancellationStatus(
        "FULFILLING",
        new Date(baseTime),
        baseTime + ORDER_CANCEL_WINDOW_MS + 1000
      );
      expect(check.allowed).toBe(false);
      expect(check.expired).toBe(true);
      expect(check.reason).toContain("1-hour cancellation window");
    });

    it("blocks cancellation once order is SHIPPED or DELIVERED even inside 1 hour", () => {
      for (const status of ["SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]) {
        const check = getCancellationStatus(
          status,
          new Date(baseTime),
          baseTime + 10 * 60 * 1000
        );
        expect(check.allowed).toBe(false);
        expect(check.blockedByStatus).toBe(true);
      }
    });
  });

  describe("72-hour post-delivery replacement & return window", () => {
    it("allows return or replacement within 72 hours after delivery", () => {
      const deliveredAt = new Date(baseTime);
      const status = getReturnReplacementStatus(
        "DELIVERED",
        deliveredAt,
        null,
        baseTime + 71 * 60 * 60 * 1000
      );
      expect(status.eligible).toBe(true);
      expect(status.expired).toBe(false);
    });

    it("blocks return or replacement after 72 hours from delivery", () => {
      const deliveredAt = new Date(baseTime);
      const status = getReturnReplacementStatus(
        "DELIVERED",
        deliveredAt,
        null,
        baseTime + ORDER_RETURN_WINDOW_MS + 1
      );
      expect(status.eligible).toBe(false);
      expect(status.expired).toBe(true);
      expect(status.reason).toContain("72-hour return & replacement window");
    });

    it("blocks duplicate active return or replacement requests", () => {
      const status = getReturnReplacementStatus(
        "DELIVERED",
        new Date(baseTime),
        { status: "REQUESTED", type: "REPLACEMENT" },
        baseTime + 60 * 60 * 1000
      );
      expect(status.eligible).toBe(false);
      expect(status.alreadyActive).toBe(true);
    });

    it("resolves delivered timestamp from status log when present", () => {
      const logTime = "2026-12-26T12:00:00.000Z";
      const deliveredAt = getDeliveredTimestamp("DELIVERED", new Date(baseTime), [
        { toStatus: "DELIVERED", createdAt: logTime },
      ]);
      expect(deliveredAt?.toISOString()).toBe(logTime);
    });
  });

  describe("7-day delivery commitment & delay reporting", () => {
    it("calculates expected delivery date at +7 days and detects overdue active orders", () => {
      const createdAt = new Date(baseTime);
      const onTime = getDeliverySchedule(
        "SHIPPED",
        createdAt,
        null,
        baseTime + 3 * 24 * 60 * 60 * 1000
      );
      expect(onTime.expectedDeliveryAt.getTime()).toBe(baseTime + ORDER_DELIVERY_MS);
      expect(onTime.isOverdue).toBe(false);
      expect(onTime.canReportDelay).toBe(true);

      const overdue = getDeliverySchedule(
        "SHIPPED",
        createdAt,
        null,
        baseTime + ORDER_DELIVERY_MS + 60 * 1000
      );
      expect(overdue.isOverdue).toBe(true);
      expect(overdue.canReportDelay).toBe(true);
    });

    it("disables delay reporting once delivered or cancelled", () => {
      for (const status of ["DELIVERED", "CANCELLED", "REFUNDED"]) {
        const schedule = getDeliverySchedule(
          status,
          new Date(baseTime),
          null,
          baseTime + ORDER_DELIVERY_MS + 1000
        );
        expect(schedule.isOverdue).toBe(false);
        expect(schedule.canReportDelay).toBe(false);
      }
    });

    it("formats remaining durations human-readably", () => {
      expect(formatRemainingDuration(45 * 60 * 1000)).toBe("45m");
      expect(formatRemainingDuration(26 * 60 * 60 * 1000)).toBe("1d 2h");
    });
  });
});
