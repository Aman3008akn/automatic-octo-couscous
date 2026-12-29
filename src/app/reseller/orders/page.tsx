"use client";

import { useEffect, useState } from "react";
import {
  getResellerFulfillmentOrders,
  markOrderQualityChecked,
  updateFulfillmentStatus,
} from "@/server/orders";
import { getDeliverySchedule } from "@/lib/order-policies";
import { StatusBadge } from "@/components/ui/status-badge";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";

type OrderItem = Awaited<ReturnType<typeof getResellerFulfillmentOrders>>[number];

export default function ResellerFulfillmentOrdersPage() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<OrderItem[]>([]);

  const [trackingNumber, setTrackingNumber] = useState("");
  const [carrier, setCarrier] = useState("Delhivery");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [verifyingQcId, setVerifyingQcId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function loadQueue(silent = false) {
    if (!silent) setLoading(true);
    getResellerFulfillmentOrders()
      .then((res) => setItems(res))
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }

  useEffect(() => {
    loadQueue();
  }, []);

  useRealtimeRefresh(["orders"], () => {
    loadQueue(true);
  });

  async function handleVerifyQc(orderId: string, orderNumber: string) {
    setVerifyingQcId(orderId);
    setNotice(null);
    const res = await markOrderQualityChecked(orderId);
    setVerifyingQcId(null);
    if (!res.ok) {
      setNotice({ type: "err", text: res.error });
    } else {
      setNotice({ type: "ok", text: `Quality Check verified for #${orderNumber}.` });
      loadQueue();
    }
  }

  async function handleMarkShipped(orderId: string) {
    setUpdatingId(orderId);
    setNotice(null);
    const res = await updateFulfillmentStatus(orderId, "SHIPPED", trackingNumber, carrier);
    setUpdatingId(null);
    if (!res.ok) {
      setNotice({ type: "err", text: res.error || "Unable to mark shipped." });
    } else {
      setTrackingNumber("");
      loadQueue();
    }
  }

  async function handleMarkDelivered(orderId: string) {
    setUpdatingId(orderId);
    setNotice(null);
    const res = await updateFulfillmentStatus(orderId, "DELIVERED");
    setUpdatingId(null);
    if (!res.ok) {
      setNotice({ type: "err", text: res.error || "Unable to mark delivered." });
    } else {
      loadQueue();
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-medium text-amber-500 uppercase tracking-wider">
            Reseller Operations
          </span>
          <LiveStatusBadge />
        </div>
        <h1 className="text-3xl font-display font-bold text-ink">Fulfillment &amp; Order Queue</h1>
        <p className="text-xs text-navy-600 mt-1">
          Verify Quality Check before shipping/delivery. All orders are promised within 7 days.
        </p>
      </div>

      {notice && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between ${
            notice.type === "ok"
              ? "border-success/30 bg-success/10 text-success"
              : "border-danger/30 bg-danger/10 text-danger"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <Card>
        <CardHeader className="border-b border-line pb-3">
          <CardTitle className="text-lg">Customer Orders ({items.length})</CardTitle>
          <CardDescription>Complete Quality Check inspection prior to shipping and meet the 7-day delivery commitment</CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <p className="p-6 text-center text-xs text-navy-600 animate-pulse">Loading fulfillment queue...</p>
          ) : items.length === 0 ? (
            <div className="p-12 text-center text-navy-600">
              <p className="text-base font-semibold text-ink">No customer orders in queue.</p>
              <p className="text-xs text-navy-400 mt-1">Orders for your approved listings will appear here upon purchase.</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {items.map((item) => {
                const qcPassed = Boolean(item.qualityCheckedAt);
                const schedule = getDeliverySchedule(
                  item.status,
                  item.createdAt,
                  item.expectedDeliveryAt
                );
                const grossINR = ((item.unitPriceCentsSnap * item.quantity) / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 });
                const netINR = (((item.unitPriceCentsSnap * item.quantity) - item.commissionCentsSnap) / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 });

                return (
                  <div key={item.orderItemId} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-navy-50/40">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold font-mono text-ink text-sm">{item.orderNumber}</p>
                        <StatusBadge status={item.status} />
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                            qcPassed
                              ? "border-success/30 bg-success/10 text-success"
                              : "border-amber-300 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {qcPassed ? "✓ QC Passed" : "QC Pending"}
                        </span>
                        {schedule.canReportDelay && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              schedule.isOverdue
                                ? "border-danger/30 bg-danger/10 text-danger"
                                : "border-line bg-white text-navy-600"
                            }`}
                          >
                            {schedule.isOverdue
                              ? "OVERDUE (>7d)"
                              : `ETA ${schedule.expectedDeliveryAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-ink">{item.titleSnapshot}</p>
                      <p className="text-xs text-navy-600">
                        Customer: {item.customerName} • SKU: <span className="font-mono">{item.skuSnapshot}</span> • Qty: {item.quantity}
                      </p>
                      <p className="text-xs text-navy-400 font-mono">
                        Gross: ₹{grossINR} | Net Reseller Payout: ₹{netINR}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      {!qcPassed && item.status !== "CANCELLED" && item.status !== "REFUNDED" && (
                        <Button
                          variant="secondary"
                          loading={verifyingQcId === item.orderId}
                          onClick={() => handleVerifyQc(item.orderId, item.orderNumber)}
                          className="text-xs border border-amber-400/50 bg-amber-50 text-amber-900 font-bold hover:bg-amber-100"
                        >
                          Verify QC ✓
                        </Button>
                      )}

                      {item.status !== "SHIPPED" && item.status !== "DELIVERED" && item.status !== "CANCELLED" && item.status !== "REFUNDED" ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <select
                            value={carrier}
                            onChange={(e) => setCarrier(e.target.value)}
                            className="rounded-card border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none"
                          >
                            <option value="Delhivery">Delhivery Express</option>
                            <option value="Bluedart">BlueDart</option>
                            <option value="FedEx">FedEx Express</option>
                            <option value="DTDC">DTDC Courier</option>
                          </select>
                          <input
                            type="text"
                            value={trackingNumber}
                            onChange={(e) => setTrackingNumber(e.target.value)}
                            placeholder="Tracking # e.g. 784930219"
                            className="rounded-card border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none"
                          />
                          <Button
                            variant="primary"
                            disabled={!qcPassed}
                            loading={updatingId === item.orderId}
                            onClick={() => handleMarkShipped(item.orderId)}
                            className="text-xs bg-navy-900 text-paper font-semibold hover:bg-navy-600"
                          >
                            {qcPassed ? "Mark Shipped" : "Verify QC to Ship"}
                          </Button>
                        </div>
                      ) : item.status === "SHIPPED" ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-navy-600 bg-navy-50 px-3 py-1 rounded-full">
                            ✓ Shipped
                          </span>
                          <Button
                            variant="primary"
                            disabled={!qcPassed}
                            loading={updatingId === item.orderId}
                            onClick={() => handleMarkDelivered(item.orderId)}
                            className="text-xs bg-success text-white font-semibold hover:opacity-90"
                          >
                            Mark Delivered
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs font-mono font-semibold text-success bg-success/15 px-3 py-1 rounded-full">
                          ✓ {item.status === "DELIVERED" ? "Delivered" : item.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
