"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { useSession } from "@/lib/supabase/hooks";
import { cancelOrder, getMyOrders } from "@/server/orders";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import { BuyAgainButton, CopyOrderNumberButton } from "@/components/orders/order-detail-actions";
import {
  formatOrderDate,
  formatOrderINR,
  formatRemainingDuration,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
} from "@/components/orders/order-utils";

type OrderRecord = Awaited<ReturnType<typeof getMyOrders>>[number];
type FilterKey = "ALL" | "ACTIVE" | "DELIVERED" | "CANCELLED";

const ACTIVE_STATUSES = new Set(["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED"]);
const CANCELLED_STATUSES = new Set(["CANCELLED", "REFUNDED"]);

function getStatusNote(status: string, paymentMethod?: string | null) {
  switch (status) {
    case "PENDING_PAYMENT":
      return paymentMethod === "COD"
        ? "Order placed (Cash on Delivery) — preparing for dispatch"
        : "Order placed — awaiting payment confirmation";
    case "PAID":
      return "Payment verified — queued for fulfillment";
    case "FULFILLING":
      return "Seller is packing your items for shipment";
    case "SHIPPED":
      return "Package is on the way";
    case "DELIVERED":
      return "Delivered to your shipping address";
    case "CANCELLED":
      return "Order cancelled";
    case "REFUNDED":
      return "Refund processed";
    default:
      return "Order recorded";
  }
}

export default function CustomerOrdersPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [placedOrderNumber, setPlacedOrderNumber] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    const placed = new URLSearchParams(window.location.search).get("placed");
    if (placed) setPlacedOrderNumber(placed);
  }, []);

  function fetchOrders(silent = false) {
    if (!silent) setLoading(true);
    setLoadError(null);
    getMyOrders()
      .then((res) => setOrders(res))
      .catch((err: any) => {
        if (!silent) setLoadError(err?.message || "Failed to load orders.");
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }

  useEffect(() => {
    if (session) {
      fetchOrders();
    } else if (sessionStatus !== "loading") {
      setLoading(false);
    }
  }, [session, sessionStatus]);

  useRealtimeRefresh(
    ["orders", "support"],
    () => {
      if (session) fetchOrders(true);
    },
    { enabled: Boolean(session) }
  );

  async function handleCancelOrder(orderId: string) {
    setCancellingId(orderId);
    setCancelError(null);
    try {
      const res = await cancelOrder(orderId);
      if (!res.ok) {
        setCancelError(res.error || "Failed to cancel order.");
      } else {
        setConfirmCancelId(null);
        const refreshed = await getMyOrders();
        setOrders(refreshed);
      }
    } catch (err: any) {
      setCancelError(err?.message || "Failed to cancel order.");
    } finally {
      setCancellingId(null);
    }
  }

  const stats = useMemo(() => {
    const activeCount = orders.filter((o) => ACTIVE_STATUSES.has(o.status)).length;
    const deliveredCount = orders.filter((o) => o.status === "DELIVERED").length;
    const cancelledCount = orders.filter((o) => CANCELLED_STATUSES.has(o.status)).length;
    const totalSpentCents = orders
      .filter((o) => !CANCELLED_STATUSES.has(o.status))
      .reduce((sum, o) => sum + o.totalCents, 0);

    return { activeCount, deliveredCount, cancelledCount, totalSpentCents };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      if (filter === "ACTIVE" && !ACTIVE_STATUSES.has(ord.status)) return false;
      if (filter === "DELIVERED" && ord.status !== "DELIVERED") return false;
      if (filter === "CANCELLED" && !CANCELLED_STATUSES.has(ord.status)) return false;

      if (!q) return true;
      if (ord.orderNumber.toLowerCase().includes(q)) return true;
      return ord.items.some(
        (it) =>
          it.titleSnapshot.toLowerCase().includes(q) ||
          it.skuSnapshot.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, searchQuery]);

  if (sessionStatus === "loading" || loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 min-h-screen">
        <div className="mb-8 space-y-2">
          <div className="h-4 w-32 rounded bg-navy-100/70 animate-pulse" />
          <div className="h-9 w-56 rounded bg-navy-100 animate-pulse" />
        </div>
        <div className="space-y-6">
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="rounded-2xl border border-line bg-white p-6 space-y-4 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-5 w-48 rounded bg-navy-50" />
                <div className="h-6 w-24 rounded-full bg-navy-50" />
              </div>
              <div className="flex gap-4">
                <div className="h-20 w-20 rounded-xl bg-navy-50" />
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-2/3 rounded bg-navy-50" />
                  <div className="h-4 w-1/3 rounded bg-navy-50" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full shadow-sm">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900 text-amber-400">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <CardTitle className="font-display text-2xl">Sign In Required</CardTitle>
            <CardDescription>
              Sign in to view and track your Cartygo marketplace orders.
            </CardDescription>
          </CardHeader>
          <div className="p-6 pt-0">
            <Link href="/login?callbackUrl=/orders">
              <Button variant="primary" className="w-full">
                Sign In to Continue
              </Button>
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: "ALL", label: "All Orders", count: orders.length },
    { key: "ACTIVE", label: "Active", count: stats.activeCount },
    { key: "DELIVERED", label: "Delivered", count: stats.deliveredCount },
    { key: "CANCELLED", label: "Cancelled", count: stats.cancelledCount },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 min-h-screen">
      {/* Order Placed Confirmation Banner */}
      {placedOrderNumber && (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-success/30 bg-success/10 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success" />
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Order #{placedOrderNumber} placed successfully!
              </h2>
              <p className="text-sm text-navy-600 mt-0.5">
                Thank you for shopping on Cartygo. Your order confirmation and invoice summary are ready below.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link href={`/orders/${placedOrderNumber}`}>
              <Button variant="primary" className="h-9 text-xs gap-1.5">
                <span>View Receipt & Track</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
            <button
              type="button"
              onClick={() => setPlacedOrderNumber(null)}
              aria-label="Dismiss banner"
              className="rounded-lg p-1.5 text-navy-400 hover:bg-white/70 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-amber-600">
              Purchase Ledger
            </span>
            <LiveStatusBadge />
          </div>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-ink">
            My Orders
          </h1>
          <p className="mt-1 text-sm text-navy-600">
            Track live fulfillment status, inspect receipts, or reorder verified items.
          </p>
        </div>

        <Link href="/search" className="shrink-0">
          <Button variant="secondary" className="gap-2 text-xs">
            <ShoppingBag className="h-4 w-4 text-amber-600" />
            <span>Continue Shopping</span>
          </Button>
        </Link>
      </div>

      {/* Summary Metrics Strip */}
      {orders.length > 0 && (
        <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-line bg-white p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-navy-400">
                Total Orders
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">{orders.length}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy-900">
              <Package className="h-5 w-5" />
            </div>
          </div>

          <div className="rounded-xl border border-line bg-white p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-navy-400">
                Active Shipments
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">
                {stats.activeCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-600">
              <Truck className="h-5 w-5" />
            </div>
          </div>

          <div className="rounded-xl border border-line bg-white p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-navy-400">
                Net Order Value
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {formatOrderINR(stats.totalSpentCents)}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success/15 text-success">
              <CreditCard className="h-5 w-5" />
            </div>
          </div>
        </div>
      )}

      {/* Filter Tabs & Search */}
      {orders.length > 0 && (
        <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {filterTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all border ${
                    active
                      ? "border-navy-900 bg-navy-900 text-white shadow-sm"
                      : "border-line bg-white text-navy-600 hover:border-navy-300 hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active ? "bg-white/15 text-amber-400" : "bg-navy-50 text-navy-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order # or product..."
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-8 text-xs text-ink outline-none transition focus:border-navy-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {loadError && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-danger/25 bg-danger/10 p-4 text-sm text-danger">
          <span>{loadError}</span>
          <Button variant="secondary" onClick={() => fetchOrders()} className="h-8 text-xs">
            Retry
          </Button>
        </div>
      )}

      {cancelError && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-danger/25 bg-danger/10 p-4 text-sm text-danger">
          <span>{cancelError}</span>
          <button
            type="button"
            onClick={() => setCancelError(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Orders List / Empty States */}
      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-white px-6 py-20 text-center shadow-sm">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-navy-50 text-navy-400">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <h2 className="font-display text-2xl font-bold text-ink">No orders placed yet</h2>
          <p className="mt-2 max-w-md text-sm text-navy-600">
            Explore curated listings from verified Cartygo resellers and place your first order.
          </p>
          <Link href="/" className="mt-6">
            <Button variant="primary" className="px-7">
              Start Shopping
            </Button>
          </Link>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
          <p className="font-display text-lg font-bold text-ink">No matching orders found</p>
          <p className="mt-1 text-sm text-navy-600">
            Try clearing your search filter or switching tabs.
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setFilter("ALL");
              setSearchQuery("");
            }}
            className="mt-4 text-xs"
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((ord) => {
            const totalUnits = ord.items.reduce((sum, it) => sum + it.quantity, 0);
            const destination =
              ord.shippingAddress?.city && ord.shippingAddress?.state
                ? `${ord.shippingAddress.city}, ${ord.shippingAddress.state}`
                : ord.shippingAddress?.city || null;
            const cancelStatus = getCancellationStatus(ord.status, ord.createdAt);
            const canCancel = cancelStatus.allowed;
            const deliverySchedule = getDeliverySchedule(
              ord.status,
              ord.createdAt,
              ord.expectedDeliveryAt
            );
            const deliveredAt = getDeliveredTimestamp(
              ord.status,
              ord.updatedAt,
              ord.statusLog
            );
            const returnEligibility = getReturnReplacementStatus(
              ord.status,
              deliveredAt,
              ord.afterSalesRequests?.[0] ?? null
            );
            const isConfirmingCancel = confirmCancelId === ord.id;

            return (
              <article
                key={ord.id}
                className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition-shadow hover:shadow-md"
              >
                {/* Order Ledger Header */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-navy-50/50 px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                    <div>
                      <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-navy-400">
                        Order Placed
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-ink">
                        {formatOrderDate(ord.createdAt)}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-navy-400">
                        Total ({totalUnits} {totalUnits === 1 ? "item" : "items"})
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-ink">
                        {formatOrderINR(ord.totalCents)}
                      </p>
                    </div>

                    {destination && (
                      <div className="hidden sm:block">
                        <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-navy-400">
                          Ship To
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-sm font-medium text-navy-600">
                          <MapPin className="h-3.5 w-3.5 text-navy-400" />
                          <span>{destination}</span>
                        </p>
                      </div>
                    )}

                    {ord.paymentMethod && (
                      <div className="hidden md:block">
                        <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-navy-400">
                          Payment
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-navy-600">
                          {ord.paymentMethod === "COD" ? "Cash on Delivery" : "Online (Card/UPI)"}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 ml-auto">
                    <CopyOrderNumberButton orderNumber={ord.orderNumber} />
                    <StatusBadge status={ord.status} />
                  </div>
                </div>

                {/* Order Line Items */}
                <div className="divide-y divide-line">
                  {ord.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row gap-4 sm:items-center justify-between p-5 sm:px-6"
                    >
                      <div className="flex gap-4 items-start min-w-0 flex-1">
                        <OrderItemThumbnail src={item.imageUrl} alt={item.titleSnapshot} />

                        <div className="min-w-0 flex-1">
                          {item.productSlug ? (
                            <Link
                              href={`/products/${item.productSlug}`}
                              className="group inline-flex items-start gap-1.5"
                            >
                              <h3 className="font-semibold text-ink text-base leading-snug line-clamp-2 group-hover:text-amber-600 transition-colors">
                                {item.titleSnapshot}
                              </h3>
                            </Link>
                          ) : (
                            <h3 className="font-semibold text-ink text-base leading-snug line-clamp-2">
                              {item.titleSnapshot}
                            </h3>
                          )}

                          <p className="mt-1 text-xs text-navy-600">
                            Sold by <span className="font-semibold">{item.sellerName}</span>
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-navy-400 font-mono">
                            <span className="rounded bg-navy-50 px-2 py-0.5 text-navy-600 border border-line/60">
                              SKU: {item.skuSnapshot}
                            </span>
                            <span>•</span>
                            <span>
                              Qty: <strong className="text-ink">{item.quantity}</strong>
                            </span>
                            <span>•</span>
                            <span>{formatOrderINR(item.unitPriceCentsSnap)} each</span>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2.5">
                            {item.productSlug && (
                              <Link
                                href={`/products/${item.productSlug}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy-600 hover:border-navy-400 hover:text-ink transition-colors"
                              >
                                <span>View Item</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            )}
                            <BuyAgainButton variantId={item.variantId} />
                          </div>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between border-t border-dashed border-line pt-3 sm:border-t-0 sm:pt-0 shrink-0">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-navy-400 sm:hidden">
                          Line Total
                        </span>
                        <p className="font-mono text-base font-bold text-ink">
                          {formatOrderINR(item.unitPriceCentsSnap * item.quantity)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Card Footer */}
                <div className="flex flex-col gap-3 border-t border-line bg-paper/70 px-5 py-3.5 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-navy-600">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>{getStatusNote(ord.status, ord.paymentMethod)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {ord.status !== "CANCELLED" && ord.status !== "REFUNDED" && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold border ${
                            ord.qualityCheckedAt
                              ? "border-success/30 bg-success/10 text-success"
                              : "border-line bg-white text-navy-600"
                          }`}
                        >
                          {ord.qualityCheckedAt
                            ? "✓ Quality Checked"
                            : "Pre-Delivery Quality Check"}
                        </span>
                      )}

                      {deliverySchedule.canReportDelay && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold border ${
                            deliverySchedule.isOverdue
                              ? "border-danger/30 bg-danger/10 text-danger"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {deliverySchedule.isOverdue
                            ? "Past 7-day ETA — Notify delay"
                            : `ETA: ${formatOrderDate(deliverySchedule.expectedDeliveryAt)}`}
                        </span>
                      )}

                      {ord.status === "DELIVERED" && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold border ${
                            returnEligibility.eligible
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-line bg-white text-navy-500"
                          }`}
                        >
                          {returnEligibility.eligible
                            ? `Return/Replace: ${formatRemainingDuration(
                                returnEligibility.remainingMs
                              )} left`
                            : ord.afterSalesRequests?.[0]
                            ? `${ord.afterSalesRequests[0].type}: ${ord.afterSalesRequests[0].status}`
                            : "72h return window ended"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {deliverySchedule.canReportDelay && (
                        <Link
                          href={`/support?order=${ord.orderNumber}&category=DELIVERY_DELAY`}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                        >
                          Delivery Delayed? Notify Us
                        </Link>
                      )}
                      <Link
                        href={`/support?order=${ord.orderNumber}`}
                        className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-navy-700 hover:border-navy-400 transition-colors"
                      >
                        Customer Care
                      </Link>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                      {canCancel && !isConfirmingCancel && (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(ord.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-danger/25 bg-white px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/10 transition-colors"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>
                            Cancel Order ({formatRemainingDuration(cancelStatus.remainingMs)})
                          </span>
                        </button>
                      )}

                      {!canCancel && cancelStatus.expired && (
                        <span className="text-[11px] font-medium text-navy-500">
                          Cancel locked after 1h
                        </span>
                      )}

                      {isConfirmingCancel && (
                        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-2.5 py-1 text-xs">
                          <span className="font-semibold text-danger">Cancel?</span>
                          <button
                            type="button"
                            disabled={cancellingId === ord.id}
                            onClick={() => handleCancelOrder(ord.id)}
                            className="rounded bg-danger px-2 py-0.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            {cancellingId === ord.id ? "..." : "Yes"}
                          </button>
                          <button
                            type="button"
                            disabled={cancellingId === ord.id}
                            onClick={() => setConfirmCancelId(null)}
                            className="rounded border border-line bg-white px-2 py-0.5 font-semibold text-ink hover:bg-navy-50"
                          >
                            No
                          </button>
                        </div>
                      )}

                      <Link
                        href={`/orders/${ord.orderNumber}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-600 transition-colors"
                      >
                        <span>
                          {returnEligibility.eligible
                            ? "Details / Return / Replace"
                            : "View Full Order Details"}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
