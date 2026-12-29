"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { getAllOrdersAdmin, updateOrderStatusAdmin } from "@/server/admin-orders";
import { markOrderQualityChecked } from "@/server/orders";
import {
  formatOrderDate,
  formatOrderINR,
  getDeliverySchedule,
} from "@/components/orders/order-utils";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import type { OrderStatus } from "@prisma/client";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type AdminOrder = Awaited<ReturnType<typeof getAllOrdersAdmin>>[number];
type StatusFilter = "ALL" | "ACTIVE" | "OVERDUE" | OrderStatus;

const ALL_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "FULFILLING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
];

const ACTIVE_STATUSES = new Set<OrderStatus>([
  "PENDING_PAYMENT",
  "PAID",
  "FULFILLING",
  "SHIPPED",
]);

function formatAddressLines(order: AdminOrder) {
  const addr = order.shippingAddress;
  const name = addr?.customerName || order.user?.name || "Customer";
  const email = addr?.email || order.user?.email || "";
  const phone = addr?.phone || order.user?.phone || "";
  const street = [addr?.line1, addr?.line2].filter(Boolean).join(", ");
  const cityStatePin = [addr?.city, addr?.state].filter(Boolean).join(", ") +
    (addr?.postalCode ? ` - ${addr.postalCode}` : "");
  const fullAddress = [addr?.line1, addr?.line2, addr?.city, addr?.state, addr?.postalCode, addr?.country]
    .filter(Boolean)
    .join(", ");

  return { name, email, phone, street, cityStatePin, fullAddress };
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [updating, setUpdating] = useState<string | null>(null);
  const [verifyingQcId, setVerifyingQcId] = useState<string | null>(null);
  const [qcNotes, setQcNotes] = useState("");
  const [carrier, setCarrier] = useState("Delhivery");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ type: "success" | "warning"; text: string } | null>(null);

  const fetchOrders = async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const data = await getAllOrdersAdmin();
      setOrders(data);
    } catch (e: any) {
      console.error("Failed to load orders", e);
      if (!silent) setLoadError(e?.message || "Failed to load orders.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  useRealtimeRefresh(["orders", "support"], () => {
    void fetchOrders(true);
  });

  const stats = useMemo(() => {
    let active = 0;
    let qcPending = 0;
    let overdue = 0;
    let revenueCents = 0;

    for (const o of orders) {
      const isActive = ACTIVE_STATUSES.has(o.status);
      if (isActive) {
        active += 1;
        if (!o.qualityCheckedAt) qcPending += 1;
        if (getDeliverySchedule(o.status, o.createdAt, o.expectedDeliveryAt).isOverdue) {
          overdue += 1;
        }
      }
      if (o.status !== "CANCELLED" && o.status !== "REFUNDED") {
        revenueCents += o.totalCents;
      }
    }

    return { total: orders.length, active, qcPending, overdue, revenueCents };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter === "ACTIVE" && !ACTIVE_STATUSES.has(order.status)) return false;
      if (statusFilter === "OVERDUE") {
        const schedule = getDeliverySchedule(order.status, order.createdAt, order.expectedDeliveryAt);
        if (!schedule.isOverdue) return false;
      } else if (statusFilter !== "ALL" && statusFilter !== "ACTIVE" && order.status !== statusFilter) {
        return false;
      }

      if (!q) return true;
      const addr = formatAddressLines(order);
      if (
        order.orderNumber.toLowerCase().includes(q) ||
        addr.name.toLowerCase().includes(q) ||
        addr.email.toLowerCase().includes(q) ||
        addr.phone.toLowerCase().includes(q) ||
        addr.fullAddress.toLowerCase().includes(q)
      ) {
        return true;
      }
      return order.items.some(
        (item) =>
          item.titleSnapshot.toLowerCase().includes(q) ||
          item.skuSnapshot.toLowerCase().includes(q) ||
          item.sellerName.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const handleVerifyQualityCheck = async (orderId: string, orderNumber: string, notes?: string) => {
    setVerifyingQcId(orderId);
    setStatusNotice(null);
    try {
      const res = await markOrderQualityChecked(orderId, notes);
      if (res.ok) {
        const appliedNote = notes?.trim() || "Passed mandatory pre-delivery product quality inspection.";
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? { ...o, qualityCheckedAt: res.qualityCheckedAt, qualityCheckNotes: appliedNote }
              : o
          )
        );
        setQcNotes("");
        setStatusNotice({
          type: "success",
          text: `Pre-delivery Quality Check verified for #${orderNumber}. Ready for shipping & delivery.`,
        });
      } else {
        setStatusNotice({ type: "warning", text: res.error });
      }
    } catch {
      setStatusNotice({ type: "warning", text: "Failed to verify quality check." });
    } finally {
      setVerifyingQcId(null);
    }
  };

  const handleStatusChange = async (
    orderId: string,
    orderNumber: string,
    newStatus: OrderStatus,
    useTracking = false
  ) => {
    setUpdating(orderId);
    setStatusNotice(null);
    try {
      const res = await updateOrderStatusAdmin(
        orderId,
        newStatus,
        useTracking ? trackingNumber : undefined,
        useTracking ? carrier : undefined
      );
      if (res.ok) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: newStatus,
                  statusLog: [
                    {
                      id: `local-${Date.now()}`,
                      orderId,
                      fromStatus: o.status,
                      toStatus: newStatus,
                      actorUserId: null,
                      createdAt: new Date(),
                    },
                    ...o.statusLog,
                  ],
                }
              : o
          )
        );
        if (useTracking) setTrackingNumber("");
        if (res.emailSent) {
          setStatusNotice({
            type: "success",
            text: `Order #${orderNumber} marked ${newStatus} — notification email sent.`,
          });
        } else if (res.emailWarning) {
          setStatusNotice({
            type: "warning",
            text: `Order #${orderNumber} marked ${newStatus}, but email was not sent: ${res.emailWarning}`,
          });
        } else {
          setStatusNotice({
            type: "success",
            text: `Order #${orderNumber} marked ${newStatus}.`,
          });
        }
      } else {
        setStatusNotice({
          type: "warning",
          text: res.error || "Failed to update order status.",
        });
      }
    } catch (e) {
      console.error(e);
      setStatusNotice({ type: "warning", text: "Error updating order status." });
    } finally {
      setUpdating(null);
    }
  };

  async function handleCopyAddress(order: AdminOrder) {
    const addr = formatAddressLines(order);
    const text = [
      `Order #${order.orderNumber}`,
      addr.name,
      addr.phone ? `Phone: ${addr.phone}` : "",
      addr.email ? `Email: ${addr.email}` : "",
      addr.fullAddress,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(order.id);
      setTimeout(() => setCopiedId((curr) => (curr === order.id ? null : curr)), 2000);
    } catch {
      setStatusNotice({ type: "warning", text: "Clipboard copy unavailable." });
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-navy-500 animate-pulse">Loading orders...</div>;
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-600">
              Admin Fulfillment Center
            </span>
            <LiveStatusBadge />
          </div>
          <h1 className="text-3xl font-display font-bold text-ink">Order Management</h1>
          <p className="text-xs text-navy-600 mt-1">
            Inspect ordered items, buyer phone &amp; delivery addresses, Quality Checks, and fulfillment tracking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => fetchOrders()} className="text-xs font-semibold">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
          </Button>
          <Link href="/admin/support">
            <Button variant="secondary" className="text-xs font-semibold">
              72h Returns &amp; Delay Reports →
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-[11px] uppercase font-semibold">Total Orders</CardDescription>
            <CardTitle className="text-2xl font-display">{stats.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card className={stats.active > 0 ? "border-amber-400/50 bg-amber-50/20" : ""}>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-[11px] uppercase font-semibold">Active Orders</CardDescription>
            <CardTitle className="text-2xl font-display text-amber-700">{stats.active}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-[11px] uppercase font-semibold">QC Pending</CardDescription>
            <CardTitle className="text-2xl font-display text-navy-900">{stats.qcPending}</CardTitle>
          </CardHeader>
        </Card>
        <Card className={stats.overdue > 0 ? "border-danger/40 bg-danger/5" : ""}>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-[11px] uppercase font-semibold">Overdue &gt;7d</CardDescription>
            <CardTitle className={`text-2xl font-display ${stats.overdue > 0 ? "text-danger" : "text-success"}`}>
              {stats.overdue}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-[11px] uppercase font-semibold">Net Order Value</CardDescription>
            <CardTitle className="text-2xl font-display text-success">{formatOrderINR(stats.revenueCents)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {loadError && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger flex items-center justify-between">
          <span>{loadError}</span>
          <Button variant="secondary" onClick={() => fetchOrders()} className="h-7 text-xs">
            Retry
          </Button>
        </div>
      )}

      {statusNotice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
            statusNotice.type === "success"
              ? "border-success/30 bg-success/10 text-success"
              : "border-amber-400/40 bg-amber-400/15 text-amber-800"
          }`}
        >
          <span>{statusNotice.text}</span>
          <button type="button" onClick={() => setStatusNotice(null)} className="ml-4 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filter Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "ACTIVE", "PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED", "DELIVERED", "CANCELLED", "OVERDUE"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                statusFilter === tab
                  ? "bg-navy-900 text-white"
                  : "bg-navy-50 text-navy-600 hover:bg-navy-100"
              }`}
            >
              {tab === "ALL" ? `All (${orders.length})` : tab.replace(/_/g, " ")}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="h-4 w-4 text-navy-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order #, product, phone, PIN..."
            className="w-full rounded-card border border-line bg-white pl-9 pr-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
          />
        </div>
      </div>

      {/* Main Orders List + Sticky Details Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className={selectedOrder ? "lg:col-span-2 space-y-4" : "lg:col-span-3 space-y-4"}>
          {filteredOrders.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center text-navy-500 text-sm">
                No matching orders found.
              </CardContent>
            </Card>
          ) : (
            filteredOrders.map((order) => {
              const schedule = getDeliverySchedule(
                order.status,
                order.createdAt,
                order.expectedDeliveryAt
              );
              const qcPassed = Boolean(order.qualityCheckedAt);
              const addr = formatAddressLines(order);
              const isSelected = selectedOrder?.id === order.id;
              const visibleItems = order.items.slice(0, 3);
              const hiddenCount = Math.max(0, order.items.length - visibleItems.length);

              return (
                <div
                  key={order.id}
                  onClick={() => setSelectedOrderId(order.id)}
                  className={`rounded-xl border bg-white p-4 sm:p-5 shadow-sm transition-all cursor-pointer space-y-4 ${
                    isSelected
                      ? "border-navy-900 ring-2 ring-navy-900/15"
                      : "border-line hover:border-navy-300"
                  }`}
                >
                  {/* Top Bar: Order #, Badges, Amount, Quick Actions */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-base text-navy-900">
                          #{order.orderNumber}
                        </span>
                        <StatusBadge status={order.status} />
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                            order.paymentMethod === "COD"
                              ? "bg-purple-100 text-purple-800"
                              : order.paymentMethod === "CARD"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {order.paymentMethod || "UNKNOWN"}
                        </span>
                        {qcPassed ? (
                          <span className="inline-flex items-center rounded-full bg-success/15 text-success px-2.5 py-0.5 text-[10px] font-bold">
                            ✓ QC Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                            QC Pending
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-navy-500">
                        <span>Placed: {formatOrderDate(order.createdAt, true)}</span>
                        {ACTIVE_STATUSES.has(order.status) && (
                          <span className={`font-semibold ${schedule.isOverdue ? "text-danger" : "text-emerald-700"}`}>
                            {schedule.isOverdue
                              ? `OVERDUE (>7d, due ${formatOrderDate(schedule.expectedDeliveryAt)})`
                              : `Due by ${formatOrderDate(schedule.expectedDeliveryAt)}`}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-right mr-2">
                        <p className="font-bold text-base text-navy-900 font-mono">
                          {formatOrderINR(order.totalCents)}
                        </p>
                        <p className="text-[11px] text-navy-500">
                          {order.itemsCount} {order.itemsCount === 1 ? "unit" : "units"} ·{" "}
                          {order.shippingCents === 0 ? "Free ship" : `Ship ${formatOrderINR(order.shippingCents)}`}
                        </p>
                      </div>

                      {!qcPassed && order.status !== "CANCELLED" && order.status !== "REFUNDED" && (
                        <Button
                          variant="secondary"
                          loading={verifyingQcId === order.id}
                          onClick={() => handleVerifyQualityCheck(order.id, order.orderNumber)}
                          className="h-8 px-2.5 text-[11px] font-bold border border-amber-400/50 bg-amber-50 text-amber-900 hover:bg-amber-100"
                        >
                          Verify QC ✓
                        </Button>
                      )}

                      <select
                        aria-label={`Change status for ${order.orderNumber}`}
                        className="h-8 text-xs border border-line rounded-lg px-2 bg-white focus:outline-none focus:border-amber-500 disabled:opacity-50"
                        value={order.status}
                        disabled={updating === order.id}
                        onChange={(e) =>
                          handleStatusChange(order.id, order.orderNumber, e.target.value as OrderStatus)
                        }
                      >
                        {ALL_STATUSES.map((status) => {
                          const qcLocked = !qcPassed && (status === "SHIPPED" || status === "DELIVERED");
                          return (
                            <option key={status} value={status} disabled={qcLocked}>
                              {status}{qcLocked ? " (Verify QC first)" : ""}
                            </option>
                          );
                        })}
                      </select>

                      <Button
                        variant="secondary"
                        onClick={() => setSelectedOrderId(order.id)}
                        className="h-8 px-3 text-xs font-semibold"
                      >
                        Details →
                      </Button>
                    </div>
                  </div>

                  {/* Middle: Ordered Products + Customer Address side by side */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    {/* Ordered Products */}
                    <div className="md:col-span-7 space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-navy-500 flex items-center gap-1.5">
                        <Package className="h-3.5 w-3.5" /> Ordered Products ({order.items.length})
                      </p>
                      <div className="space-y-2">
                        {visibleItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-3 rounded-lg border border-line/80 bg-navy-50/30 p-2"
                          >
                            <OrderItemThumbnail src={item.imageUrl} alt={item.titleSnapshot} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-ink truncate">{item.titleSnapshot}</p>
                              <p className="text-[11px] text-navy-600 font-mono truncate">
                                Qty: <strong>{item.quantity}</strong> × {formatOrderINR(item.unitPriceCentsSnap)} · SKU: {item.skuSnapshot}
                              </p>
                              <p className="text-[10px] text-navy-500">Seller: {item.sellerName}</p>
                            </div>
                            <span className="text-xs font-mono font-bold text-navy-900 shrink-0">
                              {formatOrderINR(item.unitPriceCentsSnap * item.quantity)}
                            </span>
                          </div>
                        ))}
                        {hiddenCount > 0 && (
                          <p className="text-[11px] font-semibold text-amber-700 pl-1">
                            +{hiddenCount} more item{hiddenCount === 1 ? "" : "s"} (click Details to view all)
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Customer & Full Delivery Address */}
                    <div className="md:col-span-5 rounded-lg border border-line/80 bg-paper/40 p-3 space-y-1.5 text-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-navy-500 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" /> Buyer &amp; Delivery Address
                      </p>
                      <p className="font-bold text-ink">{addr.name}</p>
                      {addr.phone && (
                        <p className="text-navy-800 font-mono font-semibold flex items-center gap-1.5">
                          <Phone className="h-3 w-3 text-navy-500" /> {addr.phone}
                        </p>
                      )}
                      {addr.email && <p className="text-[11px] text-navy-600 break-all">{addr.email}</p>}
                      {addr.fullAddress ? (
                        <p className="text-[11px] text-navy-700 leading-relaxed pt-1 border-t border-line/60">
                          {addr.fullAddress}
                        </p>
                      ) : (
                        <p className="text-[11px] text-amber-700 italic">No shipping address saved on this order.</p>
                      )}

                      {(order.latestDelayTicket || order.latestAfterSales) && (
                        <div className="pt-1 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {order.latestDelayTicket && (
                            <Link
                              href="/admin/support"
                              className="rounded bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger hover:underline"
                            >
                              ⚠️ Delay Alert ({order.latestDelayTicket.status})
                            </Link>
                          )}
                          {order.latestAfterSales && (
                            <Link
                              href="/admin/support"
                              className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 hover:underline"
                            >
                              {order.latestAfterSales.type}: {order.latestAfterSales.status}
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Order Details Drawer */}
        {selectedOrder && (
          <div className="lg:col-span-1">
            <Card className="sticky top-20 border-navy-300 shadow-xl">
              <CardHeader className="flex flex-row items-start justify-between border-b border-line pb-3 gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base font-bold font-mono">
                      #{selectedOrder.orderNumber}
                    </CardTitle>
                    <StatusBadge status={selectedOrder.status} />
                  </div>
                  <CardDescription className="text-xs mt-0.5">
                    Placed {formatOrderDate(selectedOrder.createdAt, true)}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    href={`/orders/${selectedOrder.orderNumber}`}
                    className="rounded-lg border border-line px-2 py-1 text-[11px] font-semibold text-navy-700 hover:bg-navy-50 inline-flex items-center gap-1"
                  >
                    Receipt <ExternalLink className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    aria-label="Close order details"
                    onClick={() => setSelectedOrderId(null)}
                    className="rounded-full p-1 text-navy-400 hover:text-ink hover:bg-navy-100"
                  >
                    ✕
                  </button>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4 max-h-[calc(100vh-12rem)] overflow-y-auto text-xs">
                {/* Full Address + Copy */}
                {(() => {
                  const addr = formatAddressLines(selectedOrder);
                  return (
                    <div className="rounded-card border border-line bg-navy-50/50 p-3 space-y-1.5">
                      <div className="flex items-center justify-between border-b border-line pb-1">
                        <span className="font-bold text-navy-900">Shipping Address &amp; Contact</span>
                        <button
                          type="button"
                          onClick={() => handleCopyAddress(selectedOrder)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline"
                        >
                          {copiedId === selectedOrder.id ? (
                            <><Check className="h-3 w-3" /> Copied</>
                          ) : (
                            <><Copy className="h-3 w-3" /> Copy</>
                          )}
                        </button>
                      </div>
                      <p className="font-bold text-ink">{addr.name}</p>
                      {addr.phone && (
                        <p className="font-mono font-semibold text-navy-900">
                          <a href={`tel:${addr.phone}`} className="hover:underline">📞 {addr.phone}</a>
                        </p>
                      )}
                      {addr.email && <p className="text-navy-600 break-all">{addr.email}</p>}
                      {addr.street && <p className="text-ink">{addr.street}</p>}
                      {addr.cityStatePin && <p className="text-ink">{addr.cityStatePin}</p>}
                      {selectedOrder.shippingAddress?.country && (
                        <p className="text-navy-500">{selectedOrder.shippingAddress.country}</p>
                      )}
                    </div>
                  );
                })()}

                {/* Full Ordered Items List */}
                <div className="space-y-2">
                  <p className="font-bold text-navy-900">Ordered Items ({selectedOrder.items.length})</p>
                  <div className="space-y-2">
                    {selectedOrder.items.map((item) => (
                      <div key={item.id} className="flex items-start gap-2.5 rounded-card border border-line bg-white p-2.5">
                        <OrderItemThumbnail src={item.imageUrl} alt={item.titleSnapshot} size="sm" />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          {item.productSlug ? (
                            <Link
                              href={`/products/${item.productSlug}`}
                              className="font-bold text-ink hover:text-amber-700 line-clamp-2"
                            >
                              {item.titleSnapshot}
                            </Link>
                          ) : (
                            <p className="font-bold text-ink">{item.titleSnapshot}</p>
                          )}
                          <p className="text-[11px] font-mono text-navy-500">SKU: {item.skuSnapshot}</p>
                          <p className="text-[11px] text-navy-600">Seller: {item.sellerName}</p>
                          <p className="text-[11px] font-mono font-semibold text-navy-900">
                            {item.quantity} × {formatOrderINR(item.unitPriceCentsSnap)} ={" "}
                            {formatOrderINR(item.unitPriceCentsSnap * item.quantity)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Price Breakdown */}
                <div className="rounded-card border border-line bg-white p-3 space-y-1.5">
                  <p className="font-bold text-navy-900 border-b border-line pb-1">Price Breakdown</p>
                  <div className="flex justify-between">
                    <span className="text-navy-600">Subtotal</span>
                    <span className="font-mono font-semibold">{formatOrderINR(selectedOrder.subtotalCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-navy-600">Shipping</span>
                    <span className="font-mono font-semibold">
                      {selectedOrder.shippingCents === 0 ? "FREE" : formatOrderINR(selectedOrder.shippingCents)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-navy-600">Tax / GST</span>
                    <span className="font-mono font-semibold">{formatOrderINR(selectedOrder.taxCents)}</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed border-line pt-1.5 font-bold text-sm text-navy-900">
                    <span>Total ({selectedOrder.paymentMethod || "N/A"})</span>
                    <span className="font-mono">{formatOrderINR(selectedOrder.totalCents)}</span>
                  </div>
                </div>

                {/* Quality Check Controls */}
                <div className="rounded-card border border-line bg-white p-3 space-y-2">
                  <p className="font-bold text-navy-900 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-success" /> Pre-Delivery Quality Check
                  </p>
                  {selectedOrder.qualityCheckedAt ? (
                    <div className="space-y-1 text-[11px]">
                      <p className="font-semibold text-success">
                        ✓ Verified on {formatOrderDate(selectedOrder.qualityCheckedAt, true)}
                      </p>
                      {selectedOrder.qualityCheckNotes && (
                        <p className="text-navy-600 bg-navy-50/50 p-2 rounded border border-line">
                          {selectedOrder.qualityCheckNotes}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={qcNotes}
                        onChange={(e) => setQcNotes(e.target.value)}
                        placeholder="Optional QC inspection note..."
                        className="w-full rounded-card border border-line px-2.5 py-1.5 text-xs outline-none focus:border-navy-400"
                      />
                      <Button
                        variant="secondary"
                        loading={verifyingQcId === selectedOrder.id}
                        disabled={selectedOrder.status === "CANCELLED" || selectedOrder.status === "REFUNDED"}
                        onClick={() =>
                          handleVerifyQualityCheck(selectedOrder.id, selectedOrder.orderNumber, qcNotes)
                        }
                        className="w-full text-xs font-bold border border-amber-400/50 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      >
                        Verify Pre-Delivery QC ✓
                      </Button>
                    </div>
                  )}
                </div>

                {/* Dispatch Tracking & Status Update */}
                <div className="rounded-card border border-line bg-white p-3 space-y-2">
                  <p className="font-bold text-navy-900 flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-navy-700" /> Fulfillment &amp; Tracking
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      className="rounded-card border border-line bg-white px-2 py-1.5 text-xs outline-none"
                    >
                      <option value="Delhivery">Delhivery</option>
                      <option value="BlueDart">BlueDart</option>
                      <option value="DTDC">DTDC</option>
                      <option value="FedEx">FedEx</option>
                      <option value="India Post">India Post</option>
                    </select>
                    <input
                      type="text"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="Tracking # (optional)"
                      className="rounded-card border border-line px-2 py-1.5 text-xs font-mono outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      variant="secondary"
                      loading={updating === selectedOrder.id}
                      disabled={selectedOrder.status === "FULFILLING"}
                      onClick={() => handleStatusChange(selectedOrder.id, selectedOrder.orderNumber, "FULFILLING")}
                      className="text-xs"
                    >
                      Mark Fulfilling
                    </Button>
                    <Button
                      variant="primary"
                      loading={updating === selectedOrder.id}
                      disabled={!selectedOrder.qualityCheckedAt || selectedOrder.status === "SHIPPED"}
                      onClick={() =>
                        handleStatusChange(selectedOrder.id, selectedOrder.orderNumber, "SHIPPED", true)
                      }
                      className="text-xs bg-navy-900 text-white"
                    >
                      Mark Shipped
                    </Button>
                  </div>
                  <Button
                    variant="primary"
                    loading={updating === selectedOrder.id}
                    disabled={!selectedOrder.qualityCheckedAt || selectedOrder.status === "DELIVERED"}
                    onClick={() => handleStatusChange(selectedOrder.id, selectedOrder.orderNumber, "DELIVERED")}
                    className="w-full text-xs bg-success text-white hover:bg-success/90"
                  >
                    ✓ Mark Delivered
                  </Button>
                </div>

                {/* Status History */}
                {selectedOrder.statusLog.length > 0 && (
                  <div className="pt-2 border-t border-line space-y-1.5">
                    <p className="font-bold text-navy-900">Status Timeline</p>
                    <div className="space-y-1">
                      {selectedOrder.statusLog.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between rounded bg-navy-50/50 px-2 py-1 text-[11px]"
                        >
                          <span>
                            {log.fromStatus ?? "NEW"} → <strong>{log.toStatus}</strong>
                          </span>
                          <span className="font-mono text-navy-400">
                            {formatOrderDate(log.createdAt, true)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
