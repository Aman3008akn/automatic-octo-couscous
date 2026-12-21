"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@prisma/client";
import {
  resolveOrderNotificationRecipient,
  sendOrderCancellationEmail,
  sendOrderStatusUpdateEmail,
} from "@/lib/email";

export async function getAllOrdersAdmin() {
  await requireRole(["ADMIN", "SUPER_ADMIN"]);

  const orders = await prisma.order.findMany({
    include: {
      user: {
        select: {
          name: true,
          email: true,
        },
      },
      items: true,
    },
    orderBy: { createdAt: "desc" },
  });

  // Ensure serialization
  return orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    totalCents: o.totalCents,
    createdAt: o.createdAt,
    paymentMethod: (o as any).paymentMethod,
    shippingAddress: (o as any).shippingAddress,
    user: o.user,
    itemsCount: o.items.reduce((acc, item) => acc + item.quantity, 0),
  }));
}

export async function updateOrderStatusAdmin(orderId: string, newStatus: OrderStatus) {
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

  try {
    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: { status: newStatus },
      });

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
          afterJson: { status: newStatus },
        },
      });
    });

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

    revalidatePath("/admin/orders");
    revalidatePath("/orders");
    revalidatePath(`/orders/${order.orderNumber}`);
    return { ok: true, emailSent, emailWarning };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
