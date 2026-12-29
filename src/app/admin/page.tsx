import Link from "next/link";
import { redirect } from "next/navigation";
import type { OrderItem } from "@prisma/client";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/authz";
import { CONSOLE_ROLES } from "@/lib/account-navigation";
import { ORDER_DELIVERY_MS, getDeliverySchedule } from "@/lib/order-policies";
import { prisma } from "@/lib/prisma";
import { enrichOrderItems } from "@/server/order-enrichment";
import { getSumitGautamActivityLogs } from "@/server/admin-audit";
import { formatOrderDate, formatOrderINR, type OrderShippingAddress } from "@/components/orders/order-utils";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import { LiveRefresher, LiveStatusBadge } from "@/components/providers/realtime-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  try {
    await requireRole(CONSOLE_ROLES);
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/login?callbackUrl=/admin");
    if (error instanceof ForbiddenError) redirect("/403");
    throw error;
  }

  let pendingCount = 0;
  let approvedCount = 0;
  let missingPinCount = 0;
  let pendingProductsCount = 0;
  let totalOrdersCount = 0;
  let activeOrdersCount = 0;
  let qcPendingCount = 0;
  let overdueOrdersCount = 0;
  let netRevenueCents = 0;
  let openSupportCount = 0;
  let pendingReturnsCount = 0;
  let pendingPayoutsCount = 0;
  let totalAuditCount = 0;
  let recentLogs: Awaited<ReturnType<typeof prisma.auditLog.findMany>> = [];
  let recentOrders: {
    id: string;
    orderNumber: string;
    status: string;
    totalCents: number;
    paymentMethod: string | null;
    createdAt: Date;
    expectedDeliveryAt: Date;
    qualityCheckedAt: Date | null;
    shippingAddress: OrderShippingAddress | null;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    items: Awaited<ReturnType<typeof enrichOrderItems<OrderItem>>>;
  }[] = [];
  let sumitActivity: Awaited<ReturnType<typeof getSumitGautamActivityLogs>> = {
    user: null,
    logs: [],
    totalActions: 0,
    lastActive: null,
  };

  try {
    const overdueThreshold = new Date(Date.now() - ORDER_DELIVERY_MS);

    const [
      sumitRes,
      pendingApps,
      approvedResellers,
      missingPins,
      pendingProducts,
      totalOrders,
      activeOrders,
      qcPending,
      overdueOrders,
      revenueAgg,
      recentOrdersRaw,
      openSupport,
      pendingReturns,
      payoutLogs,
      auditCount,
      logs,
    ] = await Promise.all([
      getSumitGautamActivityLogs(),
      prisma.resellerApplication.count({ where: { status: "PENDING_REVIEW" } }),
      prisma.resellerProfile.count({ where: { status: "APPROVED" } }),
      prisma.resellerProfile.count({
        where: { status: "APPROVED", OR: [{ pickupPincode: null }, { pickupPincode: "" }] },
      }),
      prisma.product.count({ where: { status: "PENDING_REVIEW" } }),
      prisma.order.count(),
      prisma.order.count({
        where: { status: { in: ["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED"] } },
      }),
      prisma.order.count({
        where: {
          status: { in: ["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED"] },
          qualityCheckedAt: null,
        },
      }),
      prisma.order.count({
        where: {
          status: { in: ["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED"] },
          OR: [
            { expectedDeliveryAt: { lt: new Date() } },
            { expectedDeliveryAt: null, createdAt: { lt: overdueThreshold } },
          ],
        },
      }),
      prisma.order.aggregate({
        where: { status: { notIn: ["CANCELLED", "REFUNDED"] } },
        _sum: { totalCents: true },
      }),
      prisma.order.findMany({
        take: 6,
        orderBy: { createdAt: "desc" },
        include: {
          items: true,
          user: { select: { name: true, email: true, phone: true } },
        },
      }),
      prisma.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
      prisma.afterSalesRequest.count({ where: { status: "REQUESTED" } }),
      prisma.auditLog.findMany({
        where: { entityType: "Payout" },
        select: { entityId: true, action: true, afterJson: true },
      }),
      prisma.auditLog.count(),
      prisma.auditLog.findMany({ take: 6, orderBy: { createdAt: "desc" } }),
    ]);

    sumitActivity = sumitRes;
    pendingCount = pendingApps;
    approvedCount = approvedResellers;
    missingPinCount = missingPins;
    pendingProductsCount = pendingProducts;
    totalOrdersCount = totalOrders;
    activeOrdersCount = activeOrders;
    qcPendingCount = qcPending;
    overdueOrdersCount = overdueOrders;
    netRevenueCents = revenueAgg._sum.totalCents ?? 0;
    openSupportCount = openSupport;
    pendingReturnsCount = pendingReturns;
    totalAuditCount = auditCount;
    recentLogs = logs;

    const processedPayoutRefs = new Set<string>();
    const requestedPayoutRefs = new Set<string>();
    for (const p of payoutLogs) {
      const ref = ((p.afterJson as { reference?: string; status?: string } | null)?.reference) ?? p.entityId;
      const status = (p.afterJson as { status?: string } | null)?.status;
      if (p.action === "payout.processed" || status === "PROCESSED") processedPayoutRefs.add(ref);
      else requestedPayoutRefs.add(ref);
    }
    pendingPayoutsCount = [...requestedPayoutRefs].filter((r) => !processedPayoutRefs.has(r)).length;

    const enrichedItems = await enrichOrderItems(recentOrdersRaw.flatMap((o) => o.items));
    const itemById = new Map(enrichedItems.map((it) => [it.id, it]));

    recentOrders = recentOrdersRaw.map((o) => {
      const shipping = (o.shippingAddress ?? null) as OrderShippingAddress | null;
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalCents: o.totalCents,
        paymentMethod: o.paymentMethod,
        createdAt: o.createdAt,
        expectedDeliveryAt: o.expectedDeliveryAt ?? new Date(o.createdAt.getTime() + ORDER_DELIVERY_MS),
        qualityCheckedAt: o.qualityCheckedAt,
        shippingAddress: shipping,
        customerName: shipping?.customerName || o.user.name || o.user.email,
        customerEmail: shipping?.email || o.user.email,
        customerPhone: shipping?.phone || o.user.phone || "",
        items: o.items.map((it) => itemById.get(it.id)!),
      };
    });
  } catch (error: any) {
    if (error?.digest === "DYNAMIC_SERVER_USAGE") {
      throw error;
    }
    console.error("Database connection error in AdminDashboardPage:", error);
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <LiveRefresher topics={["orders", "support", "resellers", "catalog"]} />
      {/* Header section */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-medium text-amber-500 uppercase tracking-wider">
              Cartygo Control Tower
            </span>
            <LiveStatusBadge />
          </div>
          <h1 className="text-3xl font-display font-bold text-ink">Executive Admin Console</h1>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/admin/orders">
            <Button variant="primary" className="bg-amber-500 text-navy-900 font-bold hover:bg-amber-400">
              Manage Orders ({activeOrdersCount} active) →
            </Button>
          </Link>
          <Link href="/admin/resellers">
            <Button variant="primary" className="bg-navy-900 text-paper font-semibold hover:bg-navy-600">
              Review Applications ({pendingCount}) →
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <Card className={activeOrdersCount > 0 ? "border-amber-400/60 bg-amber-50/20" : ""}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider font-semibold">
              Orders ({totalOrdersCount} total)
            </CardDescription>
            <CardTitle className="text-3xl font-display font-bold text-ink">
              {activeOrdersCount} <span className="text-sm font-normal text-navy-500">active</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-navy-600">
            {qcPendingCount > 0 ? `${qcPendingCount} pending QC` : "All active orders QC checked"}
            {overdueOrdersCount > 0 ? ` · ${overdueOrdersCount} overdue >7d` : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider font-semibold">
              Net Store Revenue
            </CardDescription>
            <CardTitle className="text-3xl font-display font-bold text-success">
              {formatOrderINR(netRevenueCents)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-navy-600">
            Excluding cancelled &amp; refunded orders
          </CardContent>
        </Card>

        <Card className={pendingCount + pendingProductsCount > 0 ? "border-amber-400/60 bg-amber-50/20" : ""}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider font-semibold">
              Seller &amp; Product Queue
            </CardDescription>
            <CardTitle className="text-3xl font-display font-bold text-amber-600">
              {pendingCount + pendingProductsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-navy-600">
            {pendingCount} seller apps · {pendingProductsCount} products · {approvedCount} active sellers
            {missingPinCount > 0 ? ` (${missingPinCount} missing pickup PIN)` : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider font-semibold">
              Care, Payouts &amp; Audit
            </CardDescription>
            <CardTitle className="text-3xl font-display font-bold text-ink">
              {openSupportCount + pendingReturnsCount + pendingPayoutsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-navy-600">
            {openSupportCount} tickets · {pendingReturnsCount} returns · {pendingPayoutsCount} payouts · {totalAuditCount} logs
          </CardContent>
        </Card>
      </div>

      {/* Main Administrative Action Areas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Live Recent Orders Feed */}
          <Card>
            <CardHeader className="border-b border-line pb-4 flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Recent Customer Orders</CardTitle>
                <CardDescription>
                  Live incoming orders with ordered products, buyer phone &amp; shipping address
                </CardDescription>
              </div>
              <Link href="/admin/orders" className="text-xs font-bold text-amber-700 hover:underline shrink-0">
                View All ({totalOrdersCount}) →
              </Link>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-line">
              {recentOrders.length === 0 ? (
                <p className="p-6 text-center text-xs text-navy-500">No orders placed yet.</p>
              ) : (
                recentOrders.map((order) => {
                  const addr = order.shippingAddress;
                  const fullAddress = [
                    addr?.line1,
                    addr?.line2,
                    addr?.city,
                    addr?.state,
                    addr?.postalCode,
                  ]
                    .filter(Boolean)
                    .join(", ");
                  const schedule = getDeliverySchedule(
                    order.status,
                    order.createdAt,
                    order.expectedDeliveryAt
                  );

                  return (
                    <div key={order.id} className="p-4 space-y-3 hover:bg-navy-50/30 transition-colors">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/orders/${order.orderNumber}`}
                            className="font-mono font-bold text-sm text-navy-900 hover:underline"
                          >
                            #{order.orderNumber}
                          </Link>
                          <StatusBadge status={order.status} />
                          <span className="rounded bg-navy-100 px-2 py-0.5 text-[10px] font-bold text-navy-800">
                            {order.paymentMethod || "N/A"}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              order.qualityCheckedAt
                                ? "bg-success/15 text-success"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {order.qualityCheckedAt ? "✓ QC Verified" : "QC Pending"}
                          </span>
                          {schedule.isOverdue && (
                            <span className="rounded bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">
                              OVERDUE
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-sm text-navy-900">
                            {formatOrderINR(order.totalCents)}
                          </span>
                          <p className="text-[10px] text-navy-500">
                            {formatOrderDate(order.createdAt, true)}
                          </p>
                        </div>
                      </div>

                      {/* Ordered Items Preview */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {order.items.slice(0, 2).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-2.5 rounded-lg border border-line/70 bg-white p-2 text-xs"
                          >
                            <OrderItemThumbnail src={item.imageUrl} alt={item.titleSnapshot} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-ink truncate">{item.titleSnapshot}</p>
                              <p className="text-[11px] font-mono text-navy-600">
                                Qty {item.quantity} × {formatOrderINR(item.unitPriceCentsSnap)}
                              </p>
                            </div>
                          </div>
                        ))}
                        {order.items.length > 2 && (
                          <p className="text-[11px] font-semibold text-amber-700 sm:col-span-2">
                            +{order.items.length - 2} more product(s) in this order
                          </p>
                        )}
                      </div>

                      {/* Buyer & Delivery Address */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-navy-700 bg-paper/50 rounded-lg px-3 py-2 border border-line/60">
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-ink">{order.customerName}</span>
                          {order.customerPhone && (
                            <span className="font-mono text-navy-800"> · 📞 {order.customerPhone}</span>
                          )}
                          {fullAddress && <p className="text-navy-600 truncate mt-0.5">📍 {fullAddress}</p>}
                        </div>
                        <Link href="/admin/orders" className="font-bold text-navy-900 hover:text-amber-700 shrink-0">
                          Manage →
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Quick Action Navigation Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Link href="/admin/orders">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full border-amber-400/50 bg-amber-50/15">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-indigo-500/20 text-indigo-600 flex items-center justify-center font-bold mb-2">
                    📦
                  </div>
                  <CardTitle className="text-lg">Order Management ({activeOrdersCount} active)</CardTitle>
                  <CardDescription className="text-xs">
                    Inspect ordered products, full addresses, Quality Checks, and update shipment tracking.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/resellers">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-amber-400/20 text-amber-600 flex items-center justify-center font-bold mb-2">
                    📋
                  </div>
                  <CardTitle className="text-lg">Resellers &amp; Pickup PINs ({approvedCount})</CardTitle>
                  <CardDescription className="text-xs">
                    Review seller applications and configure pickup PINs for distance shipping.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/catalog">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-success/20 text-success flex items-center justify-center font-bold mb-2">
                    🛍️
                  </div>
                  <CardTitle className="text-lg">Catalog Management</CardTitle>
                  <CardDescription className="text-xs">
                    Add first-party products, set Cartygo Official pickup PIN, manage stock &amp; INR prices.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/products">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full bg-navy-50/40">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-navy-100 text-navy-600 flex items-center justify-center font-bold mb-2">
                    🛡️
                  </div>
                  <CardTitle className="text-lg">Moderation Queue ({pendingProductsCount})</CardTitle>
                  <CardDescription className="text-xs">
                    Review listing submissions from resellers before publication.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/banners">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full bg-amber-50/20">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-amber-400/20 text-amber-600 flex items-center justify-center font-bold mb-2">
                    🖼️
                  </div>
                  <CardTitle className="text-lg">Banners &amp; Promotions</CardTitle>
                  <CardDescription className="text-xs">
                    Manage storefront banners, hero carousel, and active promos.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/support">
              <Card className={`hover:border-navy-400 transition-all cursor-pointer h-full ${openSupportCount + pendingReturnsCount > 0 ? "border-amber-400/60 bg-amber-50/20" : ""}`}>
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-rose-500/15 text-rose-600 flex items-center justify-center font-bold mb-2">
                    🎧
                  </div>
                  <CardTitle className="text-lg">
                    Customer Care &amp; Returns ({openSupportCount + pendingReturnsCount})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Handle delivery delay alerts, 72-hour return/replacement requests, and support tickets.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/payouts">
              <Card className={`hover:border-navy-400 transition-all cursor-pointer h-full ${pendingPayoutsCount > 0 ? "border-amber-400/60 bg-amber-50/20" : ""}`}>
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-emerald-500/15 text-emerald-700 flex items-center justify-center font-bold mb-2">
                    💸
                  </div>
                  <CardTitle className="text-lg">
                    Payout Disbursements ({pendingPayoutsCount} pending)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Review and approve seller payout transfer requests.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link href="/admin/audit">
              <Card className="hover:border-navy-400 transition-all cursor-pointer h-full">
                <CardHeader>
                  <div className="w-10 h-10 rounded-card bg-navy-100 text-navy-700 flex items-center justify-center font-bold mb-2">
                    📜
                  </div>
                  <CardTitle className="text-lg">System Audit Trail ({totalAuditCount})</CardTitle>
                  <CardDescription className="text-xs">
                    Inspect immutable audit records for orders, sellers, payouts, and moderation.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </div>

          {/* Recent Audit Logs Table */}
          <Card>
            <CardHeader className="border-b border-line pb-4 flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Administrative Audit Logs</CardTitle>
                <CardDescription>Immutable record of status transitions and moderation decisions</CardDescription>
              </div>
              <Link href="/admin/audit" className="text-xs font-bold text-navy-900 hover:text-amber-700">
                Full Trail →
              </Link>
            </CardHeader>
            <CardContent className="pt-4">
              {recentLogs.length === 0 ? (
                <p className="text-xs text-navy-400 py-4 text-center">No audit logs recorded yet.</p>
              ) : (
                <div className="divide-y divide-line">
                  {recentLogs.map((log) => (
                    <div key={log.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-ink">{log.action}</p>
                        <p className="text-navy-600 font-mono text-[10px]">
                          Entity: {log.entityType} ({log.entityId.slice(0, 12)}...)
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-navy-400">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Platform Operational Status & Surveillance */}
        <div className="space-y-6">
          {/* Executive Admin Activity Surveillance Card */}
          <Card className="border-amber-400/80 bg-amber-50/20 shadow-md">
            <CardHeader className="pb-3 border-b border-amber-200">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded">
                  Executive Surveillance Mode
                </span>
                <span className="h-2 w-2 rounded-full bg-success animate-ping"></span>
              </div>
              <CardTitle className="text-base font-bold text-ink mt-1">
                🕵️ Admin Operator Activity Tracker
              </CardTitle>
              <CardDescription className="text-xs text-navy-600">
                Live audit monitoring feed for all administrator dashboard modifications
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-3 space-y-3 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-line">
                <span className="text-navy-600 font-medium">Monitored Admin:</span>
                <span className="font-bold text-ink">{sumitActivity.user?.name || "Sumit Gautam"}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-line">
                <span className="text-navy-600 font-medium">Admin Email:</span>
                <span className="font-mono text-[11px] text-navy-900 font-semibold">
                  {sumitActivity.user?.email || "sumitgautam@cartygo.admin"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-line">
                <span className="text-navy-600 font-medium">Role Level:</span>
                <span className="font-bold text-amber-600 bg-amber-100 px-2 py-0.5 rounded text-[10px]">
                  {sumitActivity.user?.role || "SUPER_ADMIN"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-line">
                <span className="text-navy-600 font-medium">Total Actions Tracked:</span>
                <span className="font-mono font-bold text-navy-900 text-sm">{sumitActivity.totalActions}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-line">
                <span className="text-navy-600 font-medium">Latest Activity:</span>
                <span className="font-mono text-[11px] text-navy-600">
                  {sumitActivity.lastActive ? new Date(sumitActivity.lastActive).toLocaleTimeString() : "No recent actions"}
                </span>
              </div>

              {/* Recent Activity Mini Feed */}
              <div className="pt-2">
                <p className="text-[11px] font-bold text-navy-900 mb-1.5 uppercase tracking-wider">Live Action Stream</p>
                {sumitActivity.logs.length === 0 ? (
                  <p className="text-[11px] text-navy-400 italic bg-white p-2 rounded border border-line text-center">
                    Sumit Gautam hasn&apos;t performed any admin actions yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {sumitActivity.logs.map((log: any) => (
                      <div key={log.id} className="bg-white p-2 rounded border border-line text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between font-bold text-ink">
                          <span className="text-amber-700 font-mono text-[10px]">{log.action}</span>
                          <span className="font-mono text-[9px] text-navy-400">{new Date(log.createdAt).toLocaleTimeString()}</span>
                        </div>
                        <p className="text-navy-600 text-[10px]">Entity: {log.entityType} ({log.entityId.slice(0, 10)})</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Link
                href="/admin/audit?actor=sumitgautam@cartygo.admin"
                className="block text-center w-full rounded-card bg-navy-900 py-1.5 text-xs font-bold text-amber-400 hover:bg-navy-600 transition-colors shadow-sm mt-2"
              >
                View Full Audit Logs for Sumit Gautam →
              </Link>
            </CardContent>
          </Card>

          <Card className="bg-navy-900 text-paper">
            <CardHeader>
              <CardTitle className="text-white text-lg">Server Authorization Guard</CardTitle>
              <CardDescription className="text-navy-100 text-xs">
                Every server action re-enforces role security via <code>src/lib/authz.ts</code>. Client-side UI controls are never trusted as the sole guard.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Super Admin Controls</CardTitle>
              <CardDescription>System bootstrap and role hierarchy</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-navy-600">
              <div className="flex justify-between py-1 border-b border-line">
                <span>Super Admins:</span>
                <span className="font-semibold text-ink">Primary Admin, Operations Admin</span>
              </div>
              <div className="flex justify-between py-1 border-b border-line">
                <span>Primary Privilege:</span>
                <span className="font-semibold text-amber-600">Full Root Access + Audit Monitor</span>
              </div>
              <div className="flex justify-between py-1 border-b border-line">
                <span>Secondary Privilege:</span>
                <span className="font-semibold text-success">Catalog &amp; Reseller Operations</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
