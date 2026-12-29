"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  decideAfterSalesRequestAdmin,
  getAdminSupportCenterData,
  updateSupportTicketAdmin,
} from "@/server/support";
import { StatusBadge } from "@/components/ui/status-badge";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type AdminSupportData = Awaited<ReturnType<typeof getAdminSupportCenterData>>;

export default function AdminSupportCenterPage() {
  const [data, setData] = useState<AdminSupportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"TICKETS" | "RETURNS" | "OVERDUE">("TICKETS");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [noteByReturn, setNoteByReturn] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadData(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await getAdminSupportCenterData();
      setData(res);
    } catch (err: any) {
      if (!silent) setNotice({ type: "err", text: err?.message || "Failed to load Customer Care data." });
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useRealtimeRefresh(["support", "orders"], () => {
    void loadData(true);
  });

  async function handleTicketAction(
    ticketId: string,
    status: "OPEN" | "IN_PROGRESS" | "RESOLVED"
  ) {
    setBusyId(ticketId);
    setNotice(null);
    const res = await updateSupportTicketAdmin(
      ticketId,
      status,
      replyByTicket[ticketId]
    );
    setBusyId(null);
    if (!res.ok) {
      setNotice({ type: "err", text: res.error });
    } else {
      setNotice({ type: "ok", text: `Support ticket updated to ${status}.` });
      loadData();
    }
  }

  async function handleAfterSalesDecision(
    requestId: string,
    decision: "APPROVED" | "COMPLETED" | "REJECTED"
  ) {
    setBusyId(requestId);
    setNotice(null);
    const res = await decideAfterSalesRequestAdmin(
      requestId,
      decision,
      noteByReturn[requestId]
    );
    setBusyId(null);
    if (!res.ok) {
      setNotice({ type: "err", text: res.error });
    } else {
      setNotice({ type: "ok", text: `Return/replacement request marked ${decision}.` });
      loadData();
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 text-center text-sm text-navy-600 animate-pulse">
        Loading Customer Care, Delay Reports &amp; 72-Hour Return Queue...
      </main>
    );
  }

  const tickets = data?.tickets ?? [];
  const returns = data?.afterSalesRequests ?? [];
  const overdue = data?.overdueOrders ?? [];
  const openTicketsCount = tickets.filter((t) => t.status !== "RESOLVED").length;
  const openReturnsCount = returns.filter((r) => r.status === "REQUESTED").length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-600">
              Customer Care &amp; SLA Operations
            </span>
            <LiveStatusBadge />
          </div>
          <h1 className="text-3xl font-display font-bold text-ink">
            Support, Delays &amp; 72-Hr Returns
          </h1>
        </div>
        <Link href="/admin/orders">
          <Button variant="secondary" className="text-xs font-semibold">
            ← Back to Order Management
          </Button>
        </Link>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between ${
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        <button
          onClick={() => setActiveTab("TICKETS")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === "TICKETS"
              ? "bg-navy-900 text-white"
              : "bg-navy-50 text-navy-600 hover:bg-navy-100"
          }`}
        >
          Delay Alerts &amp; Support ({openTicketsCount} open / {tickets.length})
        </button>
        <button
          onClick={() => setActiveTab("RETURNS")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === "RETURNS"
              ? "bg-navy-900 text-white"
              : "bg-navy-50 text-navy-600 hover:bg-navy-100"
          }`}
        >
          72h Returns &amp; Replacements ({openReturnsCount} pending / {returns.length})
        </button>
        <button
          onClick={() => setActiveTab("OVERDUE")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === "OVERDUE"
              ? "bg-navy-900 text-white"
              : "bg-navy-50 text-navy-600 hover:bg-navy-100"
          }`}
        >
          Overdue &gt;7 Days ({overdue.length})
        </button>
      </div>

      {/* Tab 1: Delay Alerts & Customer Care Tickets */}
      {activeTab === "TICKETS" && (
        <Card>
          <CardHeader className="border-b border-line pb-3">
            <CardTitle className="text-lg">Customer Care &amp; Delivery Delay Tickets</CardTitle>
            <CardDescription>
              Customer delay notifications and support issues submitted from Orders and /support
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-line">
            {tickets.length === 0 ? (
              <p className="p-8 text-center text-xs text-navy-500">
                No Customer Care tickets or delivery delay reports yet.
              </p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-ink text-sm">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                          t.category === "DELIVERY_DELAY"
                            ? "border-danger/30 bg-danger/10 text-danger"
                            : "border-line bg-navy-50 text-navy-700"
                        }`}
                      >
                        {t.category.replace(/_/g, " ")}
                      </span>
                      <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[10px] font-bold text-ink">
                        {t.status}
                      </span>
                      {t.orderNumber && (
                        <Link
                          href={`/orders/${t.orderNumber}`}
                          className="font-mono text-amber-700 font-bold hover:underline"
                        >
                          Order #{t.orderNumber}
                        </Link>
                      )}
                    </div>
                    <span className="font-mono text-navy-400">
                      {new Date(t.createdAt).toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div>
                    <p className="font-bold text-ink">{t.subject}</p>
                    <p className="text-navy-600 mt-1 leading-relaxed">{t.message}</p>
                    <p className="text-navy-500 mt-1 font-mono text-[11px]">
                      Customer: {t.name} • {t.email} {t.phone ? `• ${t.phone}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={replyByTicket[t.id] ?? t.adminReply ?? ""}
                      onChange={(e) =>
                        setReplyByTicket((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Reply note sent to customer email..."
                      className="flex-1 rounded-card border border-line bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-400"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        loading={busyId === t.id}
                        onClick={() => handleTicketAction(t.id, "IN_PROGRESS")}
                        className="h-8 text-xs"
                      >
                        Mark In Progress
                      </Button>
                      <Button
                        variant="primary"
                        loading={busyId === t.id}
                        onClick={() => handleTicketAction(t.id, "RESOLVED")}
                        className="h-8 bg-success text-white hover:opacity-90 text-xs font-bold"
                      >
                        Resolve &amp; Reply
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 2: 72-Hour Return & Replacement Requests */}
      {activeTab === "RETURNS" && (
        <Card>
          <CardHeader className="border-b border-line pb-3">
            <CardTitle className="text-lg">72-Hour Return &amp; Replacement Queue</CardTitle>
            <CardDescription>
              Customer return and replacement requests submitted within 72 hours of delivery
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-line">
            {returns.length === 0 ? (
              <p className="p-8 text-center text-xs text-navy-500">
                No replacement or return requests submitted yet.
              </p>
            ) : (
              returns.map((reqItem) => (
                <div key={reqItem.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-ink text-sm">
                        #{reqItem.order.orderNumber}
                      </span>
                      <span className="rounded-full bg-amber-400/20 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                        {reqItem.type}
                      </span>
                      <StatusBadge status={reqItem.status} />
                    </div>
                    <span className="font-mono text-navy-400">
                      Requested: {new Date(reqItem.requestedAt).toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div>
                    <p className="font-semibold text-ink">Reason: {reqItem.reason}</p>
                    {reqItem.details && (
                      <p className="text-navy-600 mt-1">{reqItem.details}</p>
                    )}
                    <p className="text-navy-500 mt-1 font-mono text-[11px]">
                      Customer:{" "}
                      {(reqItem.order.shippingAddress as { customerName?: string } | null)
                        ?.customerName || reqItem.order.user.name}{" "}
                      (
                      {(reqItem.order.shippingAddress as { email?: string } | null)?.email ||
                        reqItem.order.user.email}
                      ) • ₹
                      {(reqItem.order.totalCents / 100).toLocaleString("en-IN", {
                        maximumFractionDigits: 0,
                      })}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={noteByReturn[reqItem.id] ?? reqItem.adminNote ?? ""}
                      onChange={(e) =>
                        setNoteByReturn((prev) => ({
                          ...prev,
                          [reqItem.id]: e.target.value,
                        }))
                      }
                      placeholder="Pickup / replacement note for customer..."
                      className="flex-1 rounded-card border border-line bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-400"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        loading={busyId === reqItem.id}
                        onClick={() => handleAfterSalesDecision(reqItem.id, "APPROVED")}
                        className="h-8 text-xs font-bold text-success"
                      >
                        Approve
                      </Button>
                      <Button
                        variant="primary"
                        loading={busyId === reqItem.id}
                        onClick={() => handleAfterSalesDecision(reqItem.id, "COMPLETED")}
                        className="h-8 bg-success text-white hover:opacity-90 text-xs font-bold"
                      >
                        Complete
                      </Button>
                      <Button
                        variant="destructive"
                        loading={busyId === reqItem.id}
                        onClick={() => handleAfterSalesDecision(reqItem.id, "REJECTED")}
                        className="h-8 text-xs font-bold"
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Overdue Active Orders (> 7 Days) */}
      {activeTab === "OVERDUE" && (
        <Card>
          <CardHeader className="border-b border-line pb-3">
            <CardTitle className="text-lg">Orders Exceeding 7-Day Delivery Promise</CardTitle>
            <CardDescription>
              Undelivered orders older than 7 days requiring immediate fulfillment follow-up
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-line">
            {overdue.length === 0 ? (
              <p className="p-8 text-center text-xs text-success font-semibold">
                ✓ All active orders are currently within the 7-day delivery commitment!
              </p>
            ) : (
              overdue.map((ord) => (
                <div
                  key={ord.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink text-sm">
                        #{ord.orderNumber}
                      </span>
                      <StatusBadge status={ord.status} />
                      <span className="rounded bg-danger/10 text-danger px-2 py-0.5 font-bold text-[10px]">
                        {ord.qualityCheckedAt ? "QC Passed" : "QC Pending"}
                      </span>
                    </div>
                    <p className="text-navy-600">
                      {ord.customerName} ({ord.customerEmail}) • Promised by{" "}
                      <strong>{new Date(ord.expectedDeliveryAt).toLocaleDateString("en-IN")}</strong>
                    </p>
                  </div>
                  <Link href="/admin/orders">
                    <Button variant="primary" className="h-8 text-xs">
                      Manage in Orders →
                    </Button>
                  </Link>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
