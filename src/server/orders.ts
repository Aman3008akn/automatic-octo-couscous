"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSession, requireRole } from "@/lib/authz";
import { getCart } from "./cart";
import { enrichOrderItems } from "./order-enrichment";
import { broadcastRealtime, broadcastRealtimeBatch } from "./realtime";
import { PIN_PATTERN } from "./shipping";
import { orderLines } from "@/lib/christmas-spin";
import {
  ORDER_DELIVERY_MS,
  getCancellationStatus,
  getDeliveredTimestamp,
  getDeliverySchedule,
  getReturnReplacementStatus,
} from "@/lib/order-policies";
import {
  assertResellerOrderOwnership,
  requiresPreDeliveryQualityCheck,
  restoreOrderStockInTx,
  revalidateOrderPaths,
} from "./order-guards";
import type { OrderStatus } from "@prisma/client";
import {
  isDeliverableEmail,
  resolveOrderNotificationRecipient,
  resolveSupportDeskEmail,
  sendAfterSalesNotificationEmail,
  sendDeliveryDelayAlertEmail,
  sendOrderCancellationEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusUpdateEmail,
} from "@/lib/email";

const checkoutSchema = z.object({
  customerName: z.string().trim().min(1).optional(),
  email: z.string().trim().email("Valid email address is required.").optional().or(z.literal("")),
  line1: z.string().min(3, "Street address is required."),
  line2: z.string().optional(),
  city: z.string().min(2, "City is required."),
  state: z.string().min(2, "State is required."),
  postalCode: z.string().trim().regex(PIN_PATTERN, "Enter a valid six-digit delivery PIN."),
  country: z.string().min(2, "Country is required."),
  phone: z.string().min(6, "Phone number is required."),
  paymentMethod: z.enum(["CARD", "COD"]),
  expectedTotalCents: z.number().int().nonnegative().optional(),
  expectedSpinVariantId: z.string().nullable().optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export type OrderActionResult =
  | { ok: true; orderId: string; orderNumber: string; emailSent?: boolean; emailWarning?: string }
  | { ok: false; error: string; code?: string };

/** Resolve the recipient email and display name from explicit checkout input or session user. */
function resolveCheckoutRecipient(
  explicitEmail: string | undefined,
  explicitName: string | undefined,
  sessionUser: { email?: string | null; name?: string | null }
) {
  const trimmedEmail = explicitEmail?.trim() || undefined;
  const recipientEmail =
    trimmedEmail ||
    (isDeliverableEmail(sessionUser.email) ? sessionUser.email ?? undefined : undefined) ||
    sessionUser.email ||
    undefined;
  const customerName =
    explicitName?.trim() ||
    sessionUser.name ||
    recipientEmail?.split("@")[0] ||
    "Customer";

  return { recipientEmail, customerName };
}

/**
 * Transactional checkout & order creation from cart.
 */
export async function createOrderFromCart(input: CheckoutInput): Promise<OrderActionResult> {
  const session = await requireSession();
  const userId = session.user.id;

  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join(" "), code: "VALIDATION_ERROR" };
  }

  const data = parsed.data;

  // 1. Fetch current cart
  const cart = await getCart(data.postalCode);
  if (!cart || cart.items.length === 0) {
    return { ok: false, error: "Your shopping cart is empty.", code: "EMPTY_CART" };
  }
  if ((data.expectedTotalCents !== undefined && data.expectedTotalCents !== cart.totalCents) ||
    (data.expectedSpinVariantId !== undefined && data.expectedSpinVariantId !== cart.spinVariantId)) {
    return { ok: false, code: "CART_CHANGED", error: "Prices or delivery charges changed. Check your updated total before ordering." };
  }
  const pricedItems = cart.items.flatMap((item) => orderLines(item));

  for (const item of cart.items) {
    if (!item.resellerProfileId || !item.isAvailable) {
      return {
        ok: false,
        error: `"${item.title}" is no longer available from a verified reseller.`,
        code: "ITEM_UNAVAILABLE",
      };
    }
  }

  // Generate unique human-friendly order number
  const randNum = Math.floor(10000 + Math.random() * 90000);
  const orderNumber = `CTG-${new Date().getFullYear()}-${randNum}`;
  const { recipientEmail, customerName } = resolveCheckoutRecipient(
    data.email,
    data.customerName,
    session.user
  );

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // 2. Atomically reserve stock for each variant (availability already validated in batched getCart query)
        for (const item of cart.items) {
          const updateRes = await tx.inventory.updateMany({
            where: {
              variantId: item.variantId,
              available: { gte: item.quantity },
            },
            data: {
              available: { decrement: item.quantity },
              reserved: { increment: item.quantity },
            },
          });

          if (updateRes.count === 0) {
            throw new Error(`Insufficient stock for "${item.title}". Only ${item.availableStock} available.`);
          }
        }

        // Security fix: CARD and COD both start at PENDING_PAYMENT until payment confirmation
        const initialStatus: OrderStatus = "PENDING_PAYMENT";
        const expectedDeliveryAt = new Date(Date.now() + ORDER_DELIVERY_MS);

        // 3. Create Order
        const orderData: any = {
          orderNumber,
          userId,
          status: initialStatus,
          subtotalCents: cart.subtotalCents,
          shippingCents: cart.shippingCents,
          taxCents: cart.taxCents,
          totalCents: cart.totalCents,
          currency: "INR",
          paymentMethod: data.paymentMethod,
          expectedDeliveryAt,
          shippingAddress: {
            customerName,
            ...(recipientEmail ? { email: recipientEmail } : {}),
            line1: data.line1,
            line2: data.line2,
            city: data.city,
            state: data.state,
            postalCode: data.postalCode,
            country: data.country,
            phone: data.phone,
          },
        };

        const order = await tx.order.create({
          data: orderData,
        });

        // Stock, order and offer redemption commit together. A competing checkout must roll back.
        if (cart.spinVariantId) {
          const claim = await tx.christmasSpin.updateMany({
            where: { userId, variantId: cart.spinVariantId, orderId: null },
            data: { orderId: order.id },
          });
          if (claim.count !== 1) throw new Error("This offer was already used. Please review your cart.");
        }

        // 4. Batch-create OrderItems with snapshotting in a single roundtrip
        await tx.orderItem.createMany({
          data: pricedItems.map((item) => ({
            orderId: order.id,
            variantId: item.variantId,
            resellerProfileId: item.resellerProfileId,
            titleSnapshot: item.title,
            skuSnapshot: item.sku,
            unitPriceCentsSnap: item.unitPriceCents,
            quantity: item.quantity,
            commissionCentsSnap: Math.round(item.lineTotalCents * 0.15), // 15% platform commission
          })),
        });

        // 5. Clear the user's cart
        if (cart.id) {
          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        }

        // 6. Record Audit Log
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: "order.create",
            entityType: "Order",
            entityId: order.id,
            afterJson: {
              orderNumber: order.orderNumber,
              totalCents: order.totalCents,
              paymentMethod: data.paymentMethod,
              status: initialStatus,
            },
          },
        });

        return { order, orderNumber: order.orderNumber };
      },
      { maxWait: 10000, timeout: 25000 }
    );

    // 7. Dispatch Order Confirmation Email (awaited so serverless/requests complete delivery)
    let emailSent = false;
    let emailWarning: string | undefined;

    if (recipientEmail) {
      try {
        const emailRes = await sendOrderConfirmationEmail({
          toEmail: recipientEmail,
          customerName,
          orderNumber: result.orderNumber,
          items: pricedItems.map((i) => ({
            title: i.title,
            quantity: i.quantity,
            unitPriceCents: i.unitPriceCents,
            sku: i.sku,
          })),
          totalCents: cart.totalCents,
          paymentMethod: data.paymentMethod,
          shippingAddress: {
            line1: data.line1,
            line2: data.line2,
            city: data.city,
            state: data.state,
            postalCode: data.postalCode,
            country: data.country,
            phone: data.phone,
          },
          expectedDeliveryAt: result.order.expectedDeliveryAt ?? undefined,
        });
        emailSent = emailRes.ok;
        if (!emailRes.ok) {
          emailWarning = emailRes.error;
        }
      } catch (err) {
        console.error("Error sending order confirmation email:", err);
        emailWarning = err instanceof Error ? err.message : "Failed to send confirmation email.";
      }
    } else {
      emailWarning = "No email address available for this order.";
    }

    revalidateOrderPaths(result.orderNumber);
    await broadcastRealtimeBatch([
      { topic: "orders", event: "orders.updated", payload: { orderNumber: result.orderNumber, entityId: result.order.id } },
      { topic: "catalog", event: "catalog.updated" },
    ]);
    return { ok: true, orderId: result.order.id, orderNumber: result.orderNumber, emailSent, emailWarning };
  } catch (error) {
    console.error("Error creating order from cart:", error);
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Confirm payment for a pending order (called by payment gateway webhook or client verification).
 */
export async function confirmOrderPayment(orderId: string, paymentIntentId: string) {
  const session = await requireSession();
  const userId = session.user.id;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
  });

  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  if (order.userId !== userId && !["ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return { ok: false, error: "Unauthorized access to order." };
  }

  if (order.status === "PAID") {
    return { ok: true, message: "Order is already marked as paid." };
  }

  if (!paymentIntentId || paymentIntentId.trim().length < 5) {
    return { ok: false, error: "Invalid payment confirmation reference." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: { status: "PAID" },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: "PENDING_PAYMENT",
        toStatus: "PAID",
        actorUserId: userId,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "order.payment_confirmed",
        entityType: "Order",
        entityId: orderId,
        afterJson: { paymentIntentId, status: "PAID" },
      },
    });
  });

  await broadcastRealtime("orders", "orders.updated", { orderNumber: order.orderNumber, entityId: orderId });
  return { ok: true };
}

/**
 * Fetch signed-in customer's order history.
 */
export async function getMyOrders() {
  const session = await requireSession();
  const userId = session.user.id;

  const orders = await prisma.order.findMany({
    where: { userId },
    include: {
      items: true,
      statusLog: { orderBy: { createdAt: "desc" } },
      afterSalesRequests: { orderBy: { requestedAt: "desc" } },
      supportTickets: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const enrichedAllItems = await enrichOrderItems(orders.flatMap((o) => o.items));
  const itemById = new Map(enrichedAllItems.map((it) => [it.id, it]));

  return orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    subtotalCents: o.subtotalCents,
    shippingCents: o.shippingCents,
    taxCents: o.taxCents,
    totalCents: o.totalCents,
    currency: o.currency,
    paymentMethod: o.paymentMethod,
    expectedDeliveryAt:
      o.expectedDeliveryAt ?? new Date(o.createdAt.getTime() + ORDER_DELIVERY_MS),
    qualityCheckedAt: o.qualityCheckedAt,
    qualityCheckNotes: o.qualityCheckNotes,
    shippingAddress: o.shippingAddress as {
      customerName?: string;
      email?: string;
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      country?: string;
      phone?: string;
    } | null,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    items: o.items.map((it) => itemById.get(it.id)!),
    statusLog: o.statusLog,
    afterSalesRequests: o.afterSalesRequests,
    supportTickets: o.supportTickets,
  }));
}

/**
 * Fetch orders containing products owned by the reseller profile.
 */
export async function getResellerFulfillmentOrders() {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;
  const userRole = session.user.role;

  let whereClause: any = {};

  // Strict check: if role is APPROVED_RESELLER, must have a profile and only see own order items
  if (userRole === "APPROVED_RESELLER") {
    const profile = await prisma.resellerProfile.findUnique({
      where: { userId },
    });
    if (!profile) {
      return [];
    }
    whereClause = { resellerProfileId: profile.id };
  }

  const orderItems = await prisma.orderItem.findMany({
    where: whereClause,
    include: {
      order: {
        include: {
          user: { select: { name: true, email: true } },
          statusLog: { orderBy: { createdAt: "desc" } },
        },
      },
    },
    orderBy: { order: { createdAt: "desc" } },
  });

  return orderItems.map((item) => ({
    orderItemId: item.id,
    orderId: item.order.id,
    orderNumber: item.order.orderNumber,
    status: item.order.status,
    customerName: item.order.user.name || item.order.user.email,
    titleSnapshot: item.titleSnapshot,
    skuSnapshot: item.skuSnapshot,
    unitPriceCentsSnap: item.unitPriceCentsSnap,
    quantity: item.quantity,
    commissionCentsSnap: item.commissionCentsSnap,
    createdAt: item.order.createdAt,
    expectedDeliveryAt:
      item.order.expectedDeliveryAt ??
      new Date(item.order.createdAt.getTime() + ORDER_DELIVERY_MS),
    qualityCheckedAt: item.order.qualityCheckedAt,
    qualityCheckNotes: item.order.qualityCheckNotes,
    statusLog: item.order.statusLog,
  }));
}

/**
 * Verify mandatory pre-delivery product quality check (required before shipping or delivery).
 */
export async function markOrderQualityChecked(orderId: string, notes?: string) {
  const session = await requireRole(["APPROVED_RESELLER", "MODERATOR", "ADMIN", "SUPER_ADMIN"]);
  const userId = session.user.id;
  const userRole = session.user.role;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, orderNumber: true, status: true, qualityCheckedAt: true },
  });
  if (!order) {
    return { ok: false as const, error: "Order not found." };
  }

  const ownership = await assertResellerOrderOwnership(orderId, userId, userRole);
  if (!ownership.ok) {
    return { ok: false as const, error: ownership.error };
  }

  if (["CANCELLED", "REFUNDED"].includes(order.status)) {
    return { ok: false as const, error: "Cannot verify quality check on a closed order." };
  }

  const trimmedNotes =
    notes?.trim() || "Passed mandatory pre-delivery product quality inspection.";
  const checkedAt = order.qualityCheckedAt ?? new Date();

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        qualityCheckedAt: checkedAt,
        qualityCheckedByUserId: userId,
        qualityCheckNotes: trimmedNotes,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "order.quality_check_passed",
        entityType: "Order",
        entityId: orderId,
        afterJson: { qualityCheckedAt: checkedAt.toISOString(), notes: trimmedNotes },
      },
    });
  });

  revalidateOrderPaths(order.orderNumber);
  await broadcastRealtime("orders", "orders.updated", { orderNumber: order.orderNumber, entityId: orderId });
  return { ok: true as const, qualityCheckedAt: checkedAt };
}

/**
 * Reseller or admin updates order fulfillment status (e.g. FULFILLING, SHIPPED, DELIVERED).
 */
export async function updateFulfillmentStatus(orderId: string, toStatus: OrderStatus, trackingNumber?: string, carrier?: string) {
  const session = await requireRole(["APPROVED_RESELLER", "MODERATOR", "ADMIN", "SUPER_ADMIN"]);
  const userId = session.user.id;
  const userRole = session.user.role;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { name: true, email: true } },
    },
  });
  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  const ownership = await assertResellerOrderOwnership(orderId, userId, userRole);
  if (!ownership.ok) {
    return { ok: false, error: ownership.error };
  }

  if (requiresPreDeliveryQualityCheck(toStatus, order.qualityCheckedAt)) {
    return {
      ok: false,
      code: "QUALITY_CHECK_REQUIRED",
      error: "Pre-delivery Quality Check must be verified before shipping or delivering this product.",
    };
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: { status: toStatus },
        });

        if (
          toStatus === "CANCELLED" &&
          !["CANCELLED", "REFUNDED", "DELIVERED"].includes(order.status)
        ) {
          await restoreOrderStockInTx(tx, orderId);
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus,
            actorUserId: userId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: `order.fulfillment_${toStatus.toLowerCase()}`,
            entityType: "Order",
            entityId: orderId,
            afterJson: { status: toStatus, trackingNumber, carrier },
          },
        });
      },
      { maxWait: 5000, timeout: 15000 }
    );

    // Dispatch Order Status Update Email
    const { recipientEmail, customerName } = resolveOrderNotificationRecipient(order);

    if (recipientEmail) {
      try {
        await sendOrderStatusUpdateEmail({
          toEmail: recipientEmail,
          customerName,
          orderNumber: order.orderNumber,
          status: toStatus,
          trackingNumber,
          carrier,
        });
      } catch (err) {
        console.error("Error sending order status email:", err);
      }
    }

    revalidateOrderPaths(order.orderNumber);
    await broadcastRealtimeBatch([
      { topic: "orders", event: "orders.updated", payload: { orderNumber: order.orderNumber, entityId: orderId } },
      ...(toStatus === "CANCELLED" ? [{ topic: "catalog" as const, event: "catalog.updated" as const }] : []),
    ]);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Fetch a single order by ID or orderNumber for current user or admin.
 */
export async function getOrderById(orderIdOrNumber: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const isPrivileged = ["ADMIN", "SUPER_ADMIN", "SUPPORT"].includes(session.user.role);
  const isObjectId = /^[0-9a-fA-F]{24}$/.test(orderIdOrNumber);

  const order = await prisma.order.findFirst({
    where: {
      ...(isObjectId
        ? { OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }] }
        : { orderNumber: orderIdOrNumber }),
      ...(isPrivileged ? {} : { userId }),
    },
    include: {
      items: true,
      statusLog: { orderBy: { createdAt: "desc" } },
      afterSalesRequests: { orderBy: { requestedAt: "desc" } },
      supportTickets: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!order) return null;

  const enrichedItems = await enrichOrderItems(order.items);
  return {
    ...order,
    expectedDeliveryAt:
      order.expectedDeliveryAt ?? new Date(order.createdAt.getTime() + ORDER_DELIVERY_MS),
    items: enrichedItems,
  };
}

/**
 * Cancel an order strictly within 1 hour of order placement (and before shipping).
 */
export async function cancelOrder(orderId: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const isPrivileged = ["ADMIN", "SUPER_ADMIN", "SUPPORT"].includes(session.user.role);

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { name: true, email: true } },
    },
  });

  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  if (order.userId !== userId && !isPrivileged) {
    return { ok: false, error: "Unauthorized access to order." };
  }

  const cancelCheck = getCancellationStatus(order.status, order.createdAt);
  if (!cancelCheck.allowed) {
    return {
      ok: false,
      code: cancelCheck.expired ? "CANCEL_WINDOW_EXPIRED" : "CANNOT_CANCEL",
      error:
        cancelCheck.reason ||
        "Orders can only be cancelled within 1 hour of placement.",
    };
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "CANCELLED" },
      });

      await restoreOrderStockInTx(tx, orderId);

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "CANCELLED",
          actorUserId: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "order.cancelled_by_customer",
          entityType: "Order",
          entityId: orderId,
          beforeJson: { status: order.status },
          afterJson: { status: "CANCELLED" },
        },
      });
    },
    { maxWait: 5000, timeout: 15000 }
  );

  // Dispatch Order Cancellation Email
  const { recipientEmail, customerName } = resolveOrderNotificationRecipient(order);

  if (recipientEmail) {
    try {
      await sendOrderCancellationEmail({
        toEmail: recipientEmail,
        customerName,
        orderNumber: order.orderNumber,
        paymentMethod: order.paymentMethod || "COD",
        totalCents: order.totalCents,
      });
    } catch (err) {
      console.error("Error sending order cancellation email:", err);
    }
  }

  revalidateOrderPaths(order.orderNumber);
  await broadcastRealtimeBatch([
    { topic: "orders", event: "orders.updated", payload: { orderNumber: order.orderNumber, entityId: orderId } },
    { topic: "catalog", event: "catalog.updated" },
  ]);
  return { ok: true };
}

const afterSalesSchema = z.object({
  orderId: z.string().length(24, "Invalid order ID."),
  type: z.enum(["RETURN", "REPLACEMENT"]),
  reason: z.string().trim().min(3, "Please select or enter a reason.").max(200),
  details: z.string().trim().max(1500).optional(),
});

/**
 * Submit a Return or Replacement request within 72 hours after delivery.
 */
export async function requestOrderReturnOrReplacement(
  input: z.infer<typeof afterSalesSchema>
) {
  const session = await requireSession();
  const parsed = afterSalesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues.map((i) => i.message).join(" "),
    };
  }

  const { orderId, type, reason, details } = parsed.data;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { name: true, email: true } },
      statusLog: { orderBy: { createdAt: "desc" } },
      afterSalesRequests: { orderBy: { requestedAt: "desc" }, take: 1 },
    },
  });

  if (!order) {
    return { ok: false as const, error: "Order not found." };
  }

  const isPrivileged = ["ADMIN", "SUPER_ADMIN", "SUPPORT"].includes(session.user.role);
  if (order.userId !== session.user.id && !isPrivileged) {
    return { ok: false as const, error: "Unauthorized access to order." };
  }

  const deliveredAt = getDeliveredTimestamp(
    order.status,
    order.updatedAt,
    order.statusLog
  );
  const eligibility = getReturnReplacementStatus(
    order.status,
    deliveredAt,
    order.afterSalesRequests[0] ?? null
  );

  if (!eligibility.eligible) {
    return {
      ok: false as const,
      error:
        eligibility.reason ||
        "Return and replacement can only be requested within 72 hours of delivery.",
    };
  }

  const reqRecord = await prisma.$transaction(async (tx) => {
    const created = await tx.afterSalesRequest.create({
      data: {
        orderId: order.id,
        userId: order.userId,
        type,
        status: "REQUESTED",
        reason,
        details: details || null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: session.user.id,
        action: `after_sales.${type.toLowerCase()}_requested`,
        entityType: "AfterSalesRequest",
        entityId: created.id,
        afterJson: { orderNumber: order.orderNumber, type, reason },
      },
    });

    return created;
  });

  const { recipientEmail, customerName } = resolveOrderNotificationRecipient(order);
  const supportEmail = resolveSupportDeskEmail();

  await Promise.allSettled([
    ...(recipientEmail && isDeliverableEmail(recipientEmail)
      ? [
        sendAfterSalesNotificationEmail({
          toEmail: recipientEmail,
          customerName,
          orderNumber: order.orderNumber,
          type,
          status: "REQUESTED",
          reason,
        }),
      ]
      : []),
    ...(supportEmail && supportEmail !== recipientEmail
      ? [
        sendAfterSalesNotificationEmail({
          toEmail: supportEmail,
          customerName: `Cartygo Ops (${customerName})`,
          orderNumber: order.orderNumber,
          type,
          status: "REQUESTED",
          reason: details ? `${reason} — ${details}` : reason,
        }),
      ]
      : []),
  ]);

  revalidateOrderPaths(order.orderNumber);
  await broadcastRealtimeBatch([
    { topic: "orders", event: "orders.updated", payload: { orderNumber: order.orderNumber, entityId: orderId } },
    { topic: "support", event: "support.updated", payload: { orderNumber: order.orderNumber, entityId: reqRecord.id } },
  ]);
  return { ok: true as const, requestId: reqRecord.id };
}

const delayAlertSchema = z.object({
  orderId: z.string().length(24, "Invalid order ID."),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Notify Cartygo Customer Care immediately if delivery is delayed.
 */
export async function reportOrderDeliveryDelay(
  input: z.infer<typeof delayAlertSchema>
) {
  const session = await requireSession();
  const parsed = delayAlertSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid delivery delay request." };
  }

  const { orderId, note } = parsed.data;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { name: true, email: true } },
    },
  });

  if (!order) {
    return { ok: false as const, error: "Order not found." };
  }

  const isPrivileged = ["ADMIN", "SUPER_ADMIN", "SUPPORT"].includes(session.user.role);
  if (order.userId !== session.user.id && !isPrivileged) {
    return { ok: false as const, error: "Unauthorized access to order." };
  }

  const schedule = getDeliverySchedule(
    order.status,
    order.createdAt,
    order.expectedDeliveryAt
  );
  if (!schedule.canReportDelay) {
    return {
      ok: false as const,
      error: "Delivery delay cannot be reported on a completed or closed order.",
    };
  }

  const { recipientEmail, customerName } = resolveOrderNotificationRecipient(order);
  const address = order.shippingAddress as { phone?: string } | null;
  const ticketNumber = `CTG-DLY-${Math.floor(10000 + Math.random() * 90000)}`;
  const cleanMessage =
    note ||
    `Customer notified Cartygo regarding a delivery delay for order #${order.orderNumber}. Promised delivery date: ${schedule.expectedDeliveryAt.toDateString()}.`;

  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        ticketNumber,
        userId: order.userId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        category: "DELIVERY_DELAY",
        status: "OPEN",
        name: customerName,
        email: recipientEmail || "customer@cartygo.local",
        phone: address?.phone || null,
        subject: `Delivery delay reported for Order #${order.orderNumber}`,
        message: cleanMessage,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: session.user.id,
        action: "order.delivery_delay_reported",
        entityType: "SupportTicket",
        entityId: created.id,
        afterJson: {
          ticketNumber,
          orderNumber: order.orderNumber,
          isOverdue: schedule.isOverdue,
        },
      },
    });

    return created;
  });

  await sendDeliveryDelayAlertEmail({
    customerEmail: recipientEmail,
    customerName,
    customerPhone: address?.phone,
    orderNumber: order.orderNumber,
    ticketNumber: ticket.ticketNumber,
    expectedDeliveryAt: schedule.expectedDeliveryAt,
    note: note || null,
  });

  revalidateOrderPaths(order.orderNumber);
  await broadcastRealtimeBatch([
    { topic: "orders", event: "orders.updated", payload: { orderNumber: order.orderNumber, entityId: orderId } },
    { topic: "support", event: "support.updated", payload: { orderNumber: order.orderNumber, entityId: ticket.id } },
  ]);
  return { ok: true as const, ticketNumber: ticket.ticketNumber };
}
