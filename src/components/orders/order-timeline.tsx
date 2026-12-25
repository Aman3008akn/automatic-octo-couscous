import {
  Check,
  Home,
  PackageCheck,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { formatOrderDate, getDeliverySchedule } from "./order-utils";

type StatusLogEntry = {
  id: string;
  toStatus: string;
  createdAt: string | Date;
};

type TimelineProps = {
  status: string;
  createdAt?: string | Date;
  expectedDeliveryAt?: string | Date | null;
  qualityCheckedAt?: string | Date | null;
  statusLog?: StatusLogEntry[];
};

export function OrderTimeline({
  status,
  createdAt,
  expectedDeliveryAt,
  qualityCheckedAt,
  statusLog = [],
}: TimelineProps) {
  const STEPS = [
    { key: "PLACED", label: "Order Placed", description: "1h cancel window", Icon: Receipt },
    { key: "FULFILLING", label: "Preparing", description: "Packing items", Icon: PackageCheck },
    { key: "QC", label: "Quality Check", description: "Pre-delivery check", Icon: ShieldCheck },
    { key: "SHIPPED", label: "Shipped", description: "In transit", Icon: Truck },
    { key: "DELIVERED", label: "Delivered", description: "Within 7 days", Icon: Home },
  ];

  const isQualityChecked = Boolean(qualityCheckedAt);
  let currentStep = 0;
  let isCancelled = false;

  switch (status) {
    case "PENDING_PAYMENT":
    case "PAID":
      currentStep = isQualityChecked ? 2 : 0;
      break;
    case "FULFILLING":
      currentStep = isQualityChecked ? 2 : 1;
      break;
    case "SHIPPED":
      currentStep = 3;
      break;
    case "DELIVERED":
      currentStep = 4;
      break;
    case "CANCELLED":
    case "REFUNDED":
      isCancelled = true;
      break;
    default:
      currentStep = 0;
  }

  const logTimestamp = (targetStatuses: string[]) => {
    const entry = statusLog.find((log) => targetStatuses.includes(log.toStatus));
    return entry ? formatOrderDate(entry.createdAt, true) : null;
  };

  if (isCancelled) {
    const isRefunded = status === "REFUNDED";
    const cancelledAt = logTimestamp([status]);
    return (
      <div className="rounded-2xl border border-danger/25 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
            {isRefunded ? <RotateCcw className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-ink">
                {isRefunded ? "Order Refunded" : "Order Cancelled"}
              </h3>
              {cancelledAt && (
                <span className="font-mono text-xs text-navy-400">{cancelledAt}</span>
              )}
            </div>
            <p className="mt-1 text-sm text-navy-600">
              {isRefunded
                ? "Your refund has been processed back to your original payment method."
                : "This order was cancelled and will not be shipped. Any online payment is automatically refunded within 3–5 business days."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const schedule = createdAt
    ? getDeliverySchedule(status, createdAt, expectedDeliveryAt)
    : null;
  const expectedDateStr = schedule
    ? formatOrderDate(schedule.expectedDeliveryAt, false)
    : null;

  const stepDates = [
    logTimestamp(["PAID", "PENDING_PAYMENT"]) || formatOrderDate(createdAt, true),
    logTimestamp(["FULFILLING"]),
    qualityCheckedAt ? `Passed ${formatOrderDate(qualityCheckedAt, false)}` : null,
    logTimestamp(["SHIPPED"]),
    logTimestamp(["DELIVERED"]),
  ];

  const progressPct = (currentStep / (STEPS.length - 1)) * 100;

  return (
    <div className="rounded-2xl border border-line bg-white p-5 sm:p-7 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-amber-600">
            Quality Checked • 7-Day Delivery Promise
          </span>
          <h3 className="font-display text-lg font-bold text-ink">Order Tracking</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {expectedDateStr && status !== "DELIVERED" && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                schedule?.isOverdue
                  ? "border-danger/30 bg-danger/10 text-danger"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {schedule?.isOverdue
                ? `Past 7-day promise (${expectedDateStr}) — Notify us`
                : `Delivery by ${expectedDateStr} (within 7 days)`}
            </span>
          )}
          <span className="rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-600 border border-line">
            Step {currentStep + 1} of {STEPS.length}
          </span>
        </div>
      </div>

      {/* Desktop horizontal stepper */}
      <div className="hidden sm:block pt-1">
        <div className="relative mx-6 mb-3">
          <div className="absolute left-0 right-0 top-5 h-1 rounded-full bg-navy-50" />
          <div
            className="absolute left-0 top-5 h-1 rounded-full bg-success transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
          <div className="relative z-10 grid grid-cols-5 gap-2">
            {STEPS.map((step, idx) => {
              const Icon = step.Icon;
              const isCompleted =
                idx < currentStep || (idx === 2 && isQualityChecked && currentStep >= 2);
              const isCurrent = idx === currentStep && !isCompleted;
              const isReached = idx <= currentStep || isCompleted;
              const dateLabel = stepDates[idx];

              return (
                <div key={step.key} className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition-all ${
                      isCompleted
                        ? "border-success bg-success text-white shadow-sm"
                        : isCurrent
                        ? "border-navy-900 bg-navy-900 text-amber-400 ring-4 ring-amber-400/20"
                        : "border-line bg-white text-navy-300"
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="h-4 w-4 stroke-[2.5]" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                  </div>
                  <p
                    className={`mt-2.5 text-xs font-bold ${
                      isReached ? "text-ink" : "text-navy-300"
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-navy-400">
                    {dateLabel || step.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile vertical stepper */}
      <div className="space-y-4 sm:hidden">
        {STEPS.map((step, idx) => {
          const Icon = step.Icon;
          const isCompleted =
            idx < currentStep || (idx === 2 && isQualityChecked && currentStep >= 2);
          const isCurrent = idx === currentStep && !isCompleted;
          const isReached = idx <= currentStep || isCompleted;
          const dateLabel = stepDates[idx];

          return (
            <div key={step.key} className="flex items-start gap-3">
              <div className="flex flex-col items-center">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                    isCompleted
                      ? "border-success bg-success text-white"
                      : isCurrent
                      ? "border-navy-900 bg-navy-900 text-amber-400"
                      : "border-line bg-white text-navy-300"
                  }`}
                >
                  {isCompleted ? (
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  ) : (
                    <Icon className="h-4 w-4" />
                  )}
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`mt-1 h-5 w-0.5 ${isCompleted ? "bg-success" : "bg-line"}`}
                  />
                )}
              </div>
              <div className="pt-1">
                <p className={`text-xs font-bold ${isReached ? "text-ink" : "text-navy-300"}`}>
                  {step.label}
                </p>
                <p className="text-[11px] text-navy-400">
                  {dateLabel || step.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
