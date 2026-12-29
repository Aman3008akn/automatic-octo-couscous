import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  ExternalLink,
  History,
  Mail,
  MapPin,
  Phone,
  Receipt,
  ShieldCheck,
  User,
} from "lucide-react";
import { getOrderById } from "@/server/orders";
import { requireSession } from "@/lib/authz";
import { LiveRefresher, LiveStatusBadge } from "@/components/providers/realtime-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { OrderAfterSalesPanel } from "@/components/orders/order-after-sales-panel";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import {
  BuyAgainButton,
  OrderHeaderActions,
} from "@/components/orders/order-detail-actions";
import {
  formatOrderDate,
  formatOrderINR,
  type OrderShippingAddress,
} from "@/components/orders/order-utils";

export default async function OrderDetailsPage({
  params,
}: {
  params: { orderNumber: string };
}) {
  let session;
  try {
    session = await requireSession();
  } catch {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 text-center min-h-[60vh] flex flex-col items-center justify-center">
        <div className="rounded-2xl border border-line bg-white p-8 shadow-sm max-w-md w-full">
          <h1 className="font-display text-2xl font-bold text-ink mb-2">
            Sign in required
          </h1>
          <p className="text-sm text-navy-600 mb-6">
            Sign in to view full order details and tracking updates.
          </p>
          <Link href={`/login?callbackUrl=/orders/${params.orderNumber}`}>
            <Button variant="primary" className="w-full">
              Sign In
            </Button>
          </Link>
        </div>
      </main>
    );
  }

  const order = await getOrderById(params.orderNumber);

  if (!order) {
    notFound();
  }

  const shipping = (order.shippingAddress ?? null) as OrderShippingAddress | null;
  const recipientName =
    shipping?.customerName || session.user.name || session.user.email || "Customer";
  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 min-h-screen">
      <LiveRefresher topics={["orders", "support"]} orderNumber={order.orderNumber} />
      {/* Top Breadcrumb & Action Header */}
      <div className="mb-6 rounded-2xl border border-line bg-white p-5 sm:p-7 shadow-sm">
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 hover:text-amber-500 transition-colors mb-4 print:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to My Orders</span>
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                Order #{order.orderNumber}
              </h1>
              <StatusBadge status={order.status} />
              <LiveStatusBadge />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-navy-600">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-navy-400" />
                <span>Placed on {formatOrderDate(order.createdAt, true)}</span>
              </span>
              <span>•</span>
              <span>
                {totalUnits} {totalUnits === 1 ? "item" : "items"}
              </span>
              <span>•</span>
              <span className="font-mono font-semibold text-ink">
                Total {formatOrderINR(order.totalCents)}
              </span>
            </div>
          </div>

          <OrderHeaderActions
            orderId={order.id}
            orderNumber={order.orderNumber}
            status={order.status}
            createdAt={order.createdAt}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Tracking, Items & Status Log */}
        <div className="lg:col-span-2 space-y-6">
          <OrderTimeline
            status={order.status}
            createdAt={order.createdAt}
            expectedDeliveryAt={order.expectedDeliveryAt}
            qualityCheckedAt={order.qualityCheckedAt}
            statusLog={order.statusLog}
          />

          <OrderAfterSalesPanel
            orderId={order.id}
            orderNumber={order.orderNumber}
            status={order.status}
            createdAt={order.createdAt}
            updatedAt={order.updatedAt}
            expectedDeliveryAt={order.expectedDeliveryAt}
            qualityCheckedAt={order.qualityCheckedAt}
            qualityCheckNotes={order.qualityCheckNotes}
            statusLog={order.statusLog}
            afterSalesRequests={order.afterSalesRequests}
            supportTickets={order.supportTickets}
          />

          {/* Ordered Items */}
          <section className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-navy-50/50 px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  Items in this order
                </h2>
                <p className="text-xs text-navy-600">
                  Price, SKU, and seller snapshot locked at checkout
                </p>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 font-mono text-xs font-semibold text-navy-600 border border-line">
                {order.items.length} {order.items.length === 1 ? "SKU" : "SKUs"}
              </span>
            </div>

            <div className="divide-y divide-line">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="p-5 sm:p-6 flex flex-col sm:flex-row gap-4 sm:items-center justify-between"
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
                        Sold by{" "}
                        <span className="font-semibold text-ink">{item.sellerName}</span>
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-navy-400 font-mono">
                        <span className="rounded bg-navy-50 px-2 py-0.5 text-navy-600 border border-line/60">
                          SKU: {item.skuSnapshot}
                        </span>
                        <span>•</span>
                        <span>Qty: {item.quantity}</span>
                        <span>•</span>
                        <span>{formatOrderINR(item.unitPriceCentsSnap)} × {item.quantity}</span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2.5 print:hidden">
                        {item.productSlug && (
                          <Link
                            href={`/products/${item.productSlug}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy-600 hover:border-navy-400 hover:text-ink transition-colors"
                          >
                            <span>View Product</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                        <BuyAgainButton variantId={item.variantId} />
                      </div>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between border-t border-dashed border-line pt-3 sm:border-t-0 sm:pt-0 shrink-0">
                    <span className="text-[11px] font-mono uppercase text-navy-400 sm:hidden">
                      Item Total
                    </span>
                    <p className="font-mono text-base font-bold text-ink">
                      {formatOrderINR(item.unitPriceCentsSnap * item.quantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Status History Log */}
          {order.statusLog.length > 0 && (
            <section className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line bg-navy-50/50 px-5 py-4 sm:px-6">
                <History className="h-4 w-4 text-navy-600" />
                <h2 className="font-display text-base font-bold text-ink">
                  Status Activity Log
                </h2>
              </div>
              <div className="divide-y divide-line">
                {order.statusLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 sm:px-6 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <StatusBadge status={entry.toStatus} />
                      {entry.fromStatus && (
                        <span className="text-navy-400">
                          updated from{" "}
                          <span className="font-medium text-navy-600">
                            {entry.fromStatus.replace(/_/g, " ").toLowerCase()}
                          </span>
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-navy-400">
                      {formatOrderDate(entry.createdAt, true)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Payment Breakdown, Shipping & Buyer Protection */}
        <aside className="space-y-6 lg:sticky lg:top-24">
          {/* Receipt Summary */}
          <div className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between bg-navy-900 px-5 py-4 border-b border-navy-600/30">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Receipt className="h-4 w-4 text-amber-400" />
                <span>Payment Summary</span>
              </h2>
              <span className="font-mono text-[11px] uppercase tracking-wider text-amber-400">
                {order.currency || "INR"}
              </span>
            </div>

            <div className="p-5 space-y-3 text-sm text-navy-600">
              <div className="flex justify-between items-center">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-ink">
                  {formatOrderINR(order.subtotalCents)}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span>Shipping</span>
                {order.shippingCents === 0 ? (
                  <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-bold text-success">
                    FREE
                  </span>
                ) : (
                  <span className="font-mono font-semibold text-ink">
                    {formatOrderINR(order.shippingCents)}
                  </span>
                )}
              </div>

              <div className="flex justify-between items-center">
                <span>Estimated GST / Tax</span>
                <span className="font-mono font-semibold text-ink">
                  {formatOrderINR(order.taxCents)}
                </span>
              </div>

              <div className="pt-3 border-t border-dashed border-line flex justify-between items-baseline">
                <span className="font-bold text-ink">Total Amount</span>
                <span className="font-mono text-xl font-bold text-ink">
                  {formatOrderINR(order.totalCents)}
                </span>
              </div>
            </div>

            <div className="border-t border-line bg-paper/70 px-5 py-4 text-xs">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-navy-400 mb-1.5">
                Payment Mode
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 font-semibold text-ink">
                  <CreditCard className="h-3.5 w-3.5 text-amber-600" />
                  <span>
                    {order.paymentMethod === "COD"
                      ? "Cash on Delivery (COD)"
                      : order.paymentMethod === "CARD"
                      ? "Online Payment (Card / UPI)"
                      : order.paymentMethod || "Standard"}
                  </span>
                </span>
                {order.status === "PENDING_PAYMENT" && order.paymentMethod === "COD" && (
                  <span className="text-amber-600 font-medium">
                    Payable upon delivery
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Delivery & Contact Card */}
          {shipping && (
            <div className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line bg-navy-50/50 px-5 py-3.5">
                <MapPin className="h-4 w-4 text-amber-600" />
                <h2 className="font-display text-base font-bold text-ink">
                  Delivery Address
                </h2>
              </div>

              <div className="p-5 space-y-2.5 text-sm text-navy-600">
                <p className="flex items-center gap-2 font-semibold text-ink">
                  <User className="h-4 w-4 text-navy-400 shrink-0" />
                  <span>{recipientName}</span>
                </p>

                <div className="pl-6 space-y-0.5 leading-relaxed">
                  {shipping.line1 && <p>{shipping.line1}</p>}
                  {shipping.line2 && <p>{shipping.line2}</p>}
                  <p>
                    {[shipping.city, shipping.state].filter(Boolean).join(", ")}{" "}
                    {shipping.postalCode ? `— ${shipping.postalCode}` : ""}
                  </p>
                  {shipping.country && <p className="text-xs text-navy-400">{shipping.country}</p>}
                </div>

                {shipping.phone && (
                  <p className="flex items-center gap-2 pt-2 border-t border-line/70 text-xs font-mono text-ink">
                    <Phone className="h-3.5 w-3.5 text-navy-400 shrink-0" />
                    <span>{shipping.phone}</span>
                  </p>
                )}

                {shipping.email && (
                  <p className="flex items-center gap-2 text-xs text-navy-600 truncate">
                    <Mail className="h-3.5 w-3.5 text-navy-400 shrink-0" />
                    <span className="truncate">{shipping.email}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Escrow Protection Card */}
          <div className="rounded-2xl border border-navy-100 bg-navy-50/60 p-5 text-xs text-navy-600">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-success mt-0.5" />
              <div>
                <p className="font-bold text-ink">Cartygo Service &amp; Quality Guarantee</p>
                <ul className="mt-1.5 space-y-1 leading-relaxed list-disc pl-4">
                  <li>Delivery within 7 days of ordering</li>
                  <li>Mandatory quality check before delivery</li>
                  <li>1-hour cancellation window after order</li>
                  <li>72-hour return &amp; replacement post-delivery</li>
                </ul>
                <Link
                  href={`/support?order=${order.orderNumber}`}
                  className="mt-2 inline-block font-bold text-amber-700 hover:underline"
                >
                  Need help? Contact Customer Care →
                </Link>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
