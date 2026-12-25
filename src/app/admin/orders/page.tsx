"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getAllOrdersAdmin, updateOrderStatusAdmin } from "@/server/admin-orders";
import { markOrderQualityChecked } from "@/server/orders";
import { getDeliverySchedule } from "@/lib/order-policies";
import type { OrderStatus } from "@prisma/client";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";

const ALL_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "FULFILLING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
];

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Awaited<ReturnType<typeof getAllOrdersAdmin>>>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [verifyingQcId, setVerifyingQcId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ type: "success" | "warning"; text: string } | null>(null);

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const data = await getAllOrdersAdmin();
      setOrders(data);
    } catch (e) {
      console.error("Failed to load orders", e);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyQualityCheck = async (orderId: string, orderNumber: string) => {
    setVerifyingQcId(orderId);
    setStatusNotice(null);
    try {
      const res = await markOrderQualityChecked(orderId);
      if (res.ok) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, qualityCheckedAt: res.qualityCheckedAt } : o
          )
        );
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

  const handleStatusChange = async (orderId: string, orderNumber: string, newStatus: OrderStatus) => {
    setUpdating(orderId);
    setStatusNotice(null);
    try {
      const res = await updateOrderStatusAdmin(orderId, newStatus);
      if (res.ok) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
        );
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

  if (loading) {
    return <div className="p-8 text-center text-navy-500 animate-pulse">Loading orders...</div>;
  }

  return (
    <div className="max-w-7xl mx-auto py-8 px-4">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Order Management</h1>
          <p className="text-sm text-navy-500">
            Verify Pre-Delivery Quality Check, monitor 7-day delivery SLAs, and update fulfillment statuses.
          </p>
        </div>
        <Link href="/admin/support">
          <Button variant="secondary" className="text-xs font-semibold">
            View 72h Returns &amp; Delay Reports →
          </Button>
        </Link>
      </div>

      {statusNotice && (
        <div
          className={`mb-6 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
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

      <div className="bg-white rounded-xl shadow-sm border border-line overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-navy-50/50 text-navy-600 font-semibold border-b border-line uppercase text-xs tracking-wider">
              <tr>
                <th className="px-5 py-4">Order ID &amp; 7-Day ETA</th>
                <th className="px-5 py-4">Customer</th>
                <th className="px-5 py-4">Quality Check &amp; Alerts</th>
                <th className="px-5 py-4 text-right">Amount</th>
                <th className="px-5 py-4">Method</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.map((order) => {
                const schedule = getDeliverySchedule(
                  order.status,
                  order.createdAt,
                  order.expectedDeliveryAt
                );
                const qcPassed = Boolean(order.qualityCheckedAt);

                return (
                  <tr key={order.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-4">
                      <p className="font-mono font-bold text-navy-900">{order.orderNumber}</p>
                      <p className="text-xs text-navy-500 mt-0.5">
                        {new Date(order.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric", month: "short", year: "numeric",
                          hour: "2-digit", minute: "2-digit"
                        })}
                      </p>
                      {order.status !== "DELIVERED" && order.status !== "CANCELLED" && order.status !== "REFUNDED" && (
                        <p className={`text-[11px] font-semibold mt-1 ${schedule.isOverdue ? "text-danger" : "text-emerald-700"}`}>
                          {schedule.isOverdue
                            ? `OVERDUE (>7d, due ${schedule.expectedDeliveryAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })})`
                            : `Due by ${schedule.expectedDeliveryAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-bold text-navy-900">
                        {(order.shippingAddress as any)?.customerName || order.user?.name || "Unknown"}
                      </p>
                      <p className="text-xs text-navy-500">
                        {(order.shippingAddress as any)?.email || order.user?.email}
                      </p>
                      {order.shippingAddress && (
                        <p className="text-[11px] text-navy-400">
                          {(order.shippingAddress as any).city}, {(order.shippingAddress as any).postalCode}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 space-y-1.5">
                      <div>
                        {qcPassed ? (
                          <span className="inline-flex items-center rounded-full bg-success/15 text-success px-2.5 py-0.5 text-[11px] font-bold">
                            ✓ QC Verified
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            loading={verifyingQcId === order.id}
                            disabled={order.status === "CANCELLED" || order.status === "REFUNDED"}
                            onClick={() => handleVerifyQualityCheck(order.id, order.orderNumber)}
                            className="h-7 px-2.5 text-[11px] font-bold border border-amber-400/50 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          >
                            Verify QC ✓
                          </Button>
                        )}
                      </div>
                      {order.latestDelayTicket && (
                        <Link
                          href="/admin/support"
                          className="inline-block rounded bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger hover:underline"
                        >
                          ⚠️ Delay Alert ({order.latestDelayTicket.status})
                        </Link>
                      )}
                      {order.latestAfterSales && (
                        <Link
                          href="/admin/support"
                          className="inline-block rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 hover:underline ml-1"
                        >
                          {order.latestAfterSales.type}: {order.latestAfterSales.status}
                        </Link>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <p className="font-bold text-navy-900">
                        ₹{(order.totalCents / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      </p>
                      <p className="text-xs text-navy-500">{order.itemsCount} items</p>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`px-2 py-1 text-xs font-bold rounded ${
                        order.paymentMethod === "COD" 
                          ? "bg-purple-100 text-purple-700" 
                          : order.paymentMethod === "CARD" 
                            ? "bg-blue-100 text-blue-700" 
                            : "bg-gray-100 text-gray-700"
                      }`}>
                        {order.paymentMethod || "UNKNOWN"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="px-5 py-4">
                      <select
                        className="text-xs border border-line rounded px-2 py-1.5 bg-white focus:outline-none focus:border-amber-500 disabled:opacity-50"
                        value={order.status}
                        disabled={updating === order.id}
                        onChange={(e) => handleStatusChange(order.id, order.orderNumber, e.target.value as OrderStatus)}
                      >
                        {ALL_STATUSES.map((status) => {
                          const qcLocked = !qcPassed && (status === "SHIPPED" || status === "DELIVERED");
                          return (
                            <option key={status} value={status} disabled={qcLocked}>
                              Mark as {status}{qcLocked ? " (Verify QC first)" : ""}
                            </option>
                          );
                        })}
                      </select>
                    </td>
                  </tr>
                );
              })}

              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-navy-500">
                    No orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
