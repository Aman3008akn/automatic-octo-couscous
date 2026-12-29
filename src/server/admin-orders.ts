"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import { ORDER_DELIVERY_MS } from "@/lib/order-policies";
import { enrichOrderItems } from "./order-enrichment";
import { broadcastRealtimeBatch } from "./realtime";
import {
  requiresPreDeliveryQualityCheck,
  restoreOrderStockInTx,
  revalidateOrderPaths,
} from "./order-guards";
import type { OrderStatus } from "@prisma/client";
import {
  resolveOrderNotificationRecipient,
  sendOrderCancellationEmail,
  sendOrderStatusUpdateEmail,
} from "@/lib/email";

export type AdminOrderShippingAddress = {
  customerName?: string;
  email?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
};

export async function getAllOrdersAdmin() {
  await requireRole(["ADMIN", "SUPER_ADMIN", "SUPPORT"]);

  const orders = await prisma.order.findMany({
    include: {
      user: {
        select: {
          name: true,
          email: true,
          phone: true,
        },
      },
      items: true,
      statusLog: {
        orderBy: { createdAt: "desc" },
      },
      afterSalesRequests: {
        orderBy: { requestedAt: "desc" },
        take: 1,
      },
      supportTickets: {
        where: { category: "DELIVERY_DELAY" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const enrichedAllItems = await enrichOrderItems(orders.flatMap((o) => o.items));
  const itemById = new Map(enrichedAllItems.map((it) => [it.id, it]));

  // Ensure serialization
  return orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    subtotalCents: o.subtotalCents,
    shippingCents: o.shippingCents,
    taxCents: o.taxCents,
    totalCents: o.totalCents,
    currency: o.currency,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    expectedDeliveryAt:
      o.expectedDeliveryAt ?? new Date(o.createdAt.getTime() + ORDER_DELIVERY_MS),
    qualityCheckedAt: o.qualityCheckedAt,
    qualityCheckNotes: o.qualityCheckNotes,
    paymentMethod: o.paymentMethod,
    shippingAddress: o.shippingAddress as AdminOrderShippingAddress | null,
    user: o.user,
    itemsCount: o.items.reduce((acc, item) => acc + item.quantity, 0),
    items: o.items.map((it) => itemById.get(it.id)!),
    statusLog: o.statusLog,
    latestAfterSales: o.afterSalesRequests[0] ?? null,
    latestDelayTicket: o.supportTickets[0] ?? null,
  }));
}

export async function updateOrderStatusAdmin(
  orderId: string,
  newStatus: OrderStatus,
  trackingNumber?: string,
  carrier?: string
) {
  const session = await requireRole(["ADMIN", "SUPER_ADMIN"]);

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
  });
  if (!order) {
    return { ok: false, error: "Order not found" };
  }

  if (order.status === newStatus) {
    return { ok: true, emailSent: false };
  }

  if (requiresPreDeliveryQualityCheck(newStatus, order.qualityCheckedAt)) {
    return {
      ok: false,
      error:
        "Verify Pre-Delivery Quality Check first before marking this order as SHIPPED or DELIVERED.",
    };
  }

  const cleanTracking = trackingNumber?.trim() || undefined;
  const cleanCarrier = carrier?.trim() || undefined;

  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: { status: newStatus },
        });

        if (
          newStatus === "CANCELLED" &&
          !["CANCELLED", "REFUNDED", "DELIVERED"].includes(order.status)
        ) {
          await restoreOrderStockInTx(tx, orderId);
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: newStatus,
            actorUserId: session.user.id,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: session.user.id,
            action: `admin.order_status_update`,
            entityType: "Order",
            entityId: orderId,
            afterJson: {
              status: newStatus,
              ...(cleanTracking ? { trackingNumber: cleanTracking } : {}),
              ...(cleanCarrier ? { carrier: cleanCarrier } : {}),
            },
          },
        });
      },
      { maxWait: 5000, timeout: 15000 }
    );

    // Spontaneously dispatch notification email when status changes (especially DELIVERED, SHIPPED, CANCELLED)
    const { recipientEmail, customerName } = resolveOrderNotificationRecipient(order);
    let emailSent = false;
    let emailWarning: string | undefined;

    if (recipientEmail) {
      try {
        const emailRes =
          newStatus === "CANCELLED"
            ? await sendOrderCancellationEmail({
                toEmail: recipientEmail,
                customerName,
                orderNumber: order.orderNumber,
                paymentMethod: order.paymentMethod || "COD",
                totalCents: order.totalCents,
              })
            : await sendOrderStatusUpdateEmail({
                toEmail: recipientEmail,
                customerName,
                orderNumber: order.orderNumber,
                status: newStatus,
                trackingNumber: cleanTracking,
                carrier: cleanCarrier,
              });

        emailSent = emailRes.ok;
        if (!emailRes.ok) {
          emailWarning = emailRes.error;
        }
      } catch (err) {
        console.error(`[Admin Order Status Email] Failed for ${order.orderNumber}:`, err);
        emailWarning = err instanceof Error ? err.message : "Failed to send status email.";
      }
    } else {
      emailWarning = "No recipient email found on this order.";
    }

    revalidateOrderPaths(order.orderNumber);
    await broadcastRealtimeBatch([
      { topic: "orders", event: "orders.updated", payload: { orderNumber: order.orderNumber, entityId: orderId } },
      ...(newStatus === "CANCELLED" ? [{ topic: "catalog" as const, event: "catalog.updated" as const }] : []),
    ]);
    return { ok: true, emailSent, emailWarning };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
