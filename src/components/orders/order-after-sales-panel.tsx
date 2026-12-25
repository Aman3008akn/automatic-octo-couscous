"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  Mail,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import {
  CUSTOMER_CARE_CONTACT,
  ORDER_CANCEL_WINDOW_HOURS,
  ORDER_DELIVERY_DAYS,
  ORDER_RETURN_WINDOW_HOURS,
} from "@/lib/order-policies";
import {
  reportOrderDeliveryDelay,
  requestOrderReturnOrReplacement,
} from "@/server/orders";
import { Button } from "@/components/ui/button";
import {
  formatOrderDate,
  formatRemainingDuration,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
} from "./order-utils";

type AfterSalesItem = {
  id: string;
  type: string;
  status: string;
  reason: string;
  details?: string | null;
  adminNote?: string | null;
  requestedAt: string | Date;
};

type SupportTicketSummary = {
  id: string;
  ticketNumber: string;
  category: string;
  status: string;
  subject: string;
  adminReply?: string | null;
  createdAt: string | Date;
};

type PanelProps = {
  orderId: string;
  orderNumber: string;
  status: string;
  createdAt: string | Date;
  updatedAt?: string | Date | null;
  expectedDeliveryAt?: string | Date | null;
  qualityCheckedAt?: string | Date | null;
  qualityCheckNotes?: string | null;
  statusLog?: Array<{ id: string; toStatus: string; createdAt: string | Date }>;
  afterSalesRequests?: AfterSalesItem[];
  supportTickets?: SupportTicketSummary[];
};

const RETURN_REASONS = [
  "Product arrived damaged or defective",
  "Quality did not meet expectations",
  "Wrong item or variant delivered",
  "Missing parts or accessories",
  "Other issue (describe below)",
];

export function OrderAfterSalesPanel({
  orderId,
  orderNumber,
  status,
  createdAt,
  updatedAt,
  expectedDeliveryAt,
  qualityCheckedAt,
  qualityCheckNotes,
  statusLog = [],
  afterSalesRequests = [],
  supportTickets = [],
}: PanelProps) {
  const router = useRouter();

  const [showReturnForm, setShowReturnForm] = useState(false);
  const [requestType, setRequestType] = useState<"REPLACEMENT" | "RETURN">(
    "REPLACEMENT"
  );
  const [reason, setReason] = useState<string>(
    RETURN_REASONS[0] ?? "Product arrived damaged or defective"
  );
  const [details, setDetails] = useState("");
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnSuccess, setReturnSuccess] = useState<string | null>(null);

  const [showDelayForm, setShowDelayForm] = useState(false);
  const [delayNote, setDelayNote] = useState("");
  const [submittingDelay, setSubmittingDelay] = useState(false);
  const [delayError, setDelayError] = useState<string | null>(null);
  const [delaySuccess, setDelaySuccess] = useState<string | null>(null);

  const cancelStatus = getCancellationStatus(status, createdAt);
  const deliverySchedule = getDeliverySchedule(
    status,
    createdAt,
    expectedDeliveryAt
  );
  const deliveredAt = getDeliveredTimestamp(status, updatedAt, statusLog);
  const latestAfterSales = afterSalesRequests[0] ?? null;
  const returnEligibility = getReturnReplacementStatus(
    status,
    deliveredAt,
    latestAfterSales
  );
  const delayTickets = supportTickets.filter(
    (t) => t.category === "DELIVERY_DELAY"
  );

  async function handleSubmitReturn(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingReturn(true);
    setReturnError(null);
    setReturnSuccess(null);

    try {
      const res = await requestOrderReturnOrReplacement({
        orderId,
        type: requestType,
        reason,
        details: details || undefined,
      });
      if (!res.ok) {
        setReturnError(res.error || "Unable to submit return or replacement request.");
      } else {
        setReturnSuccess(
          `${requestType === "REPLACEMENT" ? "Replacement" : "Return"} request submitted! Customer Care will contact you shortly.`
        );
        setShowReturnForm(false);
        setDetails("");
        router.refresh();
      }
    } catch (err: any) {
      setReturnError(err?.message || "Failed to submit request.");
    } finally {
      setSubmittingReturn(false);
    }
  }

  async function handleReportDelay(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingDelay(true);
    setDelayError(null);
    setDelaySuccess(null);

    try {
      const res = await reportOrderDeliveryDelay({
        orderId,
        note: delayNote || undefined,
      });
      if (!res.ok) {
        setDelayError(res.error);
      } else {
        setDelaySuccess(
          `Delivery delay alert sent (Ticket #${res.ticketNumber}). Our team has been notified.`
        );
        setShowDelayForm(false);
        setDelayNote("");
        router.refresh();
      }
    } catch (err: any) {
      setDelayError(err?.message || "Failed to send delivery delay alert.");
    } finally {
      setSubmittingDelay(false);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden print:hidden">
      <div className="border-b border-line bg-navy-50/50 px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Delivery Promise, Quality Check &amp; Support
          </h2>
          <p className="text-xs text-navy-600">
            {ORDER_DELIVERY_DAYS}-day delivery • Quality check before dispatch •{" "}
            {ORDER_CANCEL_WINDOW_HOURS}h cancel • {ORDER_RETURN_WINDOW_HOURS}h
            return &amp; replacement
          </p>
        </div>
        <Link
          href={`/support?order=${orderNumber}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-navy-400 transition-colors"
        >
          <Headphones className="h-3.5 w-3.5 text-amber-600" />
          <span>Customer Care</span>
        </Link>
      </div>

      <div className="p-5 sm:p-6 space-y-5 text-xs">
        {/* 1. Quality Check Status */}
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 ${
            qualityCheckedAt
              ? "border-success/30 bg-success/5"
              : "border-amber-300/60 bg-amber-50/50"
          }`}
        >
          <ShieldCheck
            className={`h-5 w-5 shrink-0 mt-0.5 ${
              qualityCheckedAt ? "text-success" : "text-amber-600"
            }`}
          />
          <div className="space-y-1">
            <p className="font-bold text-ink text-sm">
              {qualityCheckedAt
                ? "Pre-Delivery Quality Check Passed"
                : "Mandatory Pre-Delivery Quality Check"}
            </p>
            <p className="text-navy-600 leading-relaxed">
              {qualityCheckedAt
                ? `Inspected & approved on ${formatOrderDate(qualityCheckedAt, true)}${
                    qualityCheckNotes ? ` — ${qualityCheckNotes}` : ""
                  }.`
                : "Every product is quality-checked before dispatch. Delivery begins only after passing inspection."}
            </p>
          </div>
        </div>

        {/* 2. 1-Hour Cancellation Status & 7-Day Delivery + Delay Notify */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-line bg-paper/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-ink">
              <Clock className="h-4 w-4 text-navy-600" />
              <span>Order Cancellation ({ORDER_CANCEL_WINDOW_HOURS}-Hour Rule)</span>
            </div>
            {cancelStatus.allowed ? (
              <p className="text-emerald-700 font-medium">
                Active: You can cancel this order for the next{" "}
                <strong>{formatRemainingDuration(cancelStatus.remainingMs)}</strong>{" "}
                (1-hour window after ordering).
              </p>
            ) : (
              <p className="text-navy-600">
                {cancelStatus.reason ||
                  "Orders can only be cancelled within 1 hour of order placement."}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-paper/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-ink">
              <Truck className="h-4 w-4 text-amber-600" />
              <span>Delivery Within {ORDER_DELIVERY_DAYS} Days</span>
            </div>
            <p className="text-navy-600">
              {status === "DELIVERED" ? (
                <>
                  Delivered{" "}
                  {deliveredAt
                    ? `on ${formatOrderDate(deliveredAt, true)}`
                    : "to your address"}
                  .
                </>
              ) : status === "CANCELLED" || status === "REFUNDED" ? (
                "Order closed."
              ) : (
                <>
                  Expected delivery by{" "}
                  <strong className="text-ink">
                    {formatOrderDate(deliverySchedule.expectedDeliveryAt)}
                  </strong>
                  {deliverySchedule.isOverdue ? (
                    <span className="ml-1 font-semibold text-danger">
                      (Delayed past 7-day promise)
                    </span>
                  ) : (
                    <span>
                      {" "}
                      ({deliverySchedule.daysRemaining}d remaining)
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
        </div>

        {/* 3. Notify Us on Delivery Delay */}
        {deliverySchedule.canReportDelay && (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/40 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-ink">
                    Delivery getting delayed? Notify Cartygo immediately
                  </p>
                  <p className="text-navy-600">
                    If your shipment is delayed or missing the {ORDER_DELIVERY_DAYS}
                    -day delivery commitment, let us know right away.
                  </p>
                </div>
              </div>
              {!showDelayForm && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowDelayForm(true)}
                  className="shrink-0 h-8 border border-amber-400/60 bg-white text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  Notify Delivery Delay
                </Button>
              )}
            </div>

            {delaySuccess && (
              <div className="rounded-lg border border-success/30 bg-success/10 p-3 text-success font-semibold">
                ✓ {delaySuccess}
              </div>
            )}
            {delayError && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger font-semibold">
                ⚠️ {delayError}
              </div>
            )}

            {showDelayForm && (
              <form onSubmit={handleReportDelay} className="space-y-2.5 pt-1">
                <textarea
                  rows={2}
                  value={delayNote}
                  onChange={(e) => setDelayNote(e.target.value)}
                  placeholder="Optional message for our logistics desk (e.g. No update for 3 days / call before delivery)..."
                  className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink outline-none focus:border-navy-400"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={submittingDelay}
                    className="h-8 text-xs font-bold"
                  >
                    Send Delay Notification
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={submittingDelay}
                    onClick={() => setShowDelayForm(false)}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {delayTickets.length > 0 && (
              <div className="pt-2 border-t border-amber-200/80 space-y-1.5">
                <p className="font-semibold text-navy-700">
                  Recent Delay Alerts ({delayTickets.length})
                </p>
                {delayTickets.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-line text-[11px]"
                  >
                    <span className="font-mono font-bold text-ink">
                      {t.ticketNumber}
                    </span>
                    <span className="text-navy-600">
                      Status: <strong>{t.status.replace(/_/g, " ")}</strong>
                    </span>
                    {t.adminReply && (
                      <span className="w-full text-success font-medium">
                        Reply: {t.adminReply}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. 72-Hour Replacement & Return Flow */}
        <div className="rounded-xl border border-line bg-white p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <RefreshCw className="h-4 w-4 text-navy-900 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-ink">
                  {ORDER_RETURN_WINDOW_HOURS}-Hour Replacement &amp; Return Policy
                </p>
                <p className="text-navy-600">
                  {returnEligibility.eligible
                    ? `Eligible now: ${formatRemainingDuration(
                        returnEligibility.remainingMs
                      )} remaining out of ${ORDER_RETURN_WINDOW_HOURS} hours post-delivery.`
                    : returnEligibility.reason}
                </p>
              </div>
            </div>

            {returnEligibility.eligible && !showReturnForm && (
              <Button
                type="button"
                variant="primary"
                onClick={() => setShowReturnForm(true)}
                className="shrink-0 h-8 text-xs font-bold"
              >
                Request Replacement / Return
              </Button>
            )}
          </div>

          {returnSuccess && (
            <div className="rounded-lg border border-success/30 bg-success/10 p-3 text-success font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{returnSuccess}</span>
            </div>
          )}

          {returnError && (
            <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger font-semibold">
              ⚠️ {returnError}
            </div>
          )}

          {showReturnForm && returnEligibility.eligible && (
            <form
              onSubmit={handleSubmitReturn}
              className="rounded-xl border border-line bg-navy-50/40 p-4 space-y-3"
            >
              <div className="flex flex-wrap gap-2">
                {(["REPLACEMENT", "RETURN"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setRequestType(mode)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold border transition-colors ${
                      requestType === mode
                        ? "border-navy-900 bg-navy-900 text-white"
                        : "border-line bg-white text-navy-700"
                    }`}
                  >
                    {mode === "REPLACEMENT" ? "Request Replacement" : "Request Return & Refund"}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reason *
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                >
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Additional Details
                </label>
                <textarea
                  rows={2}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Share packaging or product defect details for faster approval..."
                  className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink outline-none focus:border-navy-400"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  loading={submittingReturn}
                  className="h-8 text-xs font-bold"
                >
                  Submit {requestType === "REPLACEMENT" ? "Replacement" : "Return"} Request
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submittingReturn}
                  onClick={() => setShowReturnForm(false)}
                  className="h-8 text-xs"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {afterSalesRequests.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-line">
              <p className="font-semibold text-ink">
                Submitted Return / Replacement Requests
              </p>
              {afterSalesRequests.map((reqItem) => (
                <div
                  key={reqItem.id}
                  className="rounded-lg border border-line bg-paper/70 p-3 space-y-1 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      {reqItem.type} • {reqItem.status}
                    </span>
                    <span className="font-mono text-navy-400">
                      {formatOrderDate(reqItem.requestedAt, true)}
                    </span>
                  </div>
                  <p className="text-navy-700">Reason: {reqItem.reason}</p>
                  {reqItem.details && (
                    <p className="text-navy-600">{reqItem.details}</p>
                  )}
                  {reqItem.adminNote && (
                    <p className="text-success font-semibold">
                      Customer Care Note: {reqItem.adminNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5. Direct Customer Care Contact Bar */}
        <div className="rounded-xl border border-navy-100 bg-navy-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-bold text-ink">Need Customer Care for any problem?</p>
            <p className="text-navy-600">
              {CUSTOMER_CARE_CONTACT.hours} • {CUSTOMER_CARE_CONTACT.email}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${CUSTOMER_CARE_CONTACT.phones[0].replace(/\s+/g, "")}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink hover:border-navy-400"
            >
              <PhoneCall className="h-3 w-3 text-amber-600" />
              <span>{CUSTOMER_CARE_CONTACT.phones[0]}</span>
            </a>
            <a
              href={`mailto:${CUSTOMER_CARE_CONTACT.email}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-navy-400"
            >
              <Mail className="h-3 w-3 text-amber-600" />
              <span>Email</span>
            </a>
            <Link
              href={`/support?order=${orderNumber}`}
              className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-[11px] font-bold text-amber-400 hover:bg-navy-600"
            >
              <Headphones className="h-3 w-3" />
              <span>Open Help Desk</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
