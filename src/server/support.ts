"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireSession } from "@/lib/authz";
import { ORDER_DELIVERY_MS } from "@/lib/order-policies";
import { broadcastRealtime, broadcastRealtimeBatch } from "./realtime";
import {
  isDeliverableEmail,
  resolveOrderNotificationRecipient,
  resolveSupportDeskEmail,
  sendAfterSalesNotificationEmail,
  sendSupportTicketEmail,
} from "@/lib/email";
import type {
  AfterSalesStatus,
  SupportCategory,
  SupportTicketStatus,
} from "@prisma/client";

const createSupportSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(100),
  email: z.string().trim().email("Please provide a valid email address."),
  phone: z.string().trim().max(25).optional(),
  orderNumber: z.string().trim().max(40).optional(),
  category: z.enum([
    "DELIVERY_DELAY",
    "QUALITY_ISSUE",
    "RETURN_REPLACEMENT",
    "PAYMENT_ISSUE",
    "ORDER_CANCELLATION",
    "GENERAL",
  ]),
  subject: z.string().trim().min(3, "Subject is required.").max(160),
  message: z.string().trim().min(10, "Please describe your issue (at least 10 characters).").max(2000),
});

export type CreateSupportInput = z.infer<typeof createSupportSchema>;

export async function createSupportTicket(input: CreateSupportInput) {
  const parsed = createSupportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues.map((i) => i.message).join(" "),
    };
  }

  let session: Awaited<ReturnType<typeof requireSession>> | null = null;
  try {
    session = await requireSession();
  } catch {
    session = null;
  }
  const data = parsed.data;
  const cleanOrderNum = data.orderNumber?.replace(/^#/, "").trim() || undefined;

  let linkedOrderId: string | undefined;
  if (cleanOrderNum && session?.user?.id) {
    const matchedOrder = await prisma.order.findFirst({
      where: {
        orderNumber: cleanOrderNum,
        userId: session.user.id,
      },
      select: { id: true },
    });
    linkedOrderId = matchedOrder?.id;
  }

  const ticketNumber = `CTG-SUP-${Math.floor(10000 + Math.random() * 90000)}`;

  try {
    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber,
        userId: session?.user?.id ?? null,
        orderId: linkedOrderId ?? null,
        orderNumber: cleanOrderNum ?? null,
        category: data.category as SupportCategory,
        status: "OPEN",
        name: data.name,
        email: data.email,
        phone: data.phone || null,
        subject: data.subject,
        message: data.message,
      },
    });

    const supportDeskEmail = resolveSupportDeskEmail();
    await Promise.allSettled([
      sendSupportTicketEmail({
        toEmail: data.email,
        recipientName: data.name,
        ticketNumber: ticket.ticketNumber,
        category: data.category,
        subjectLine: data.subject,
        message: data.message,
        orderNumber: cleanOrderNum,
      }),
      ...(supportDeskEmail !== data.email
        ? [
            sendSupportTicketEmail({
              toEmail: supportDeskEmail,
              recipientName: "Cartygo Customer Care Team",
              ticketNumber: ticket.ticketNumber,
              category: data.category,
              subjectLine: `[Customer Inquiry] ${data.subject}`,
              message: `From: ${data.name} (${data.email}${data.phone ? `, ${data.phone}` : ""})\n\n${data.message}`,
              orderNumber: cleanOrderNum,
            }),
          ]
        : []),
    ]);

    revalidatePath("/support");
    revalidatePath("/admin/support");
    revalidatePath("/admin");

    await broadcastRealtime("support", "support.updated", {
      entityId: ticket.id,
      ...(cleanOrderNum ? { orderNumber: cleanOrderNum } : {}),
    });
    return { ok: true as const, ticketNumber: ticket.ticketNumber };
  } catch (err) {
    console.error("createSupportTicket failed:", err);
    return { ok: false as const, error: "Could not submit your ticket. Please try again." };
  }
}

export async function getMySupportTickets() {
  try {
    const session = await requireSession();
    return await prisma.supportTicket.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    });
  } catch {
    return [];
  }
}

export async function getAdminSupportCenterData() {
  await requireRole(["ADMIN", "SUPER_ADMIN", "SUPPORT"]);

  const overdueThreshold = new Date(Date.now() - ORDER_DELIVERY_MS);

  const [tickets, afterSalesRequests, overdueOrders] = await Promise.all([
    prisma.supportTicket.findMany({
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            expectedDeliveryAt: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.afterSalesRequest.findMany({
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            totalCents: true,
            createdAt: true,
            updatedAt: true,
            shippingAddress: true,
            user: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { requestedAt: "desc" },
      take: 100,
    }),
    prisma.order.findMany({
      where: {
        status: { in: ["PENDING_PAYMENT", "PAID", "FULFILLING", "SHIPPED"] },
        OR: [
          { expectedDeliveryAt: { lt: new Date() } },
          { expectedDeliveryAt: null, createdAt: { lt: overdueThreshold } },
        ],
      },
      include: {
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    }),
  ]);

  return {
    tickets,
    afterSalesRequests,
    overdueOrders: overdueOrders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      totalCents: o.totalCents,
      createdAt: o.createdAt,
      expectedDeliveryAt:
        o.expectedDeliveryAt ?? new Date(o.createdAt.getTime() + ORDER_DELIVERY_MS),
      qualityCheckedAt: o.qualityCheckedAt,
      customerName:
        (o.shippingAddress as { customerName?: string } | null)?.customerName ||
        o.user.name ||
        o.user.email,
      customerEmail:
        (o.shippingAddress as { email?: string } | null)?.email || o.user.email,
    })),
  };
}

export async function updateSupportTicketAdmin(
  ticketId: string,
  status: SupportTicketStatus,
  adminReply?: string
) {
  const session = await requireRole(["ADMIN", "SUPER_ADMIN", "SUPPORT"]);

  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) {
    return { ok: false as const, error: "Support ticket not found." };
  }

  const trimmedReply = adminReply?.trim() || undefined;

  await prisma.$transaction(async (tx) => {
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: {
        status,
        ...(trimmedReply !== undefined ? { adminReply: trimmedReply } : {}),
        resolvedAt: status === "RESOLVED" ? new Date() : null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: session.user.id,
        action: `support_ticket.${status.toLowerCase()}`,
        entityType: "SupportTicket",
        entityId: ticketId,
        beforeJson: { status: ticket.status },
        afterJson: { status, adminReply: trimmedReply ?? null },
      },
    });
  });

  if (trimmedReply && isDeliverableEmail(ticket.email)) {
    sendSupportTicketEmail({
      toEmail: ticket.email,
      recipientName: ticket.name,
      ticketNumber: ticket.ticketNumber,
      category: ticket.category,
      subjectLine: ticket.subject,
      message: ticket.message,
      orderNumber: ticket.orderNumber,
      adminReply: trimmedReply,
      status,
    }).catch((err) => console.error("Support ticket reply email failed:", err));
  }

  revalidatePath("/admin/support");
  revalidatePath("/admin");
  revalidatePath("/support");
  if (ticket.orderNumber) {
    revalidatePath(`/orders/${ticket.orderNumber}`);
  }
  await broadcastRealtime("support", "support.updated", {
    entityId: ticketId,
    ...(ticket.orderNumber ? { orderNumber: ticket.orderNumber } : {}),
  });
  return { ok: true as const };
}

export async function decideAfterSalesRequestAdmin(
  requestId: string,
  decision: Exclude<AfterSalesStatus, "REQUESTED">,
  adminNote?: string
) {
  const session = await requireRole(["ADMIN", "SUPER_ADMIN", "SUPPORT"]);

  const reqRecord = await prisma.afterSalesRequest.findUnique({
    where: { id: requestId },
    include: {
      order: {
        include: {
          user: { select: { name: true, email: true } },
        },
      },
    },
  });

  if (!reqRecord) {
    return { ok: false as const, error: "Return/replacement request not found." };
  }

  const trimmedNote = adminNote?.trim() || undefined;

  await prisma.$transaction(async (tx) => {
    await tx.afterSalesRequest.update({
      where: { id: requestId },
      data: {
        status: decision,
        adminNote: trimmedNote ?? reqRecord.adminNote,
        decidedAt: new Date(),
        decidedBy: session.user.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: session.user.id,
        action: `after_sales.${reqRecord.type.toLowerCase()}_${decision.toLowerCase()}`,
        entityType: "AfterSalesRequest",
        entityId: requestId,
        beforeJson: { status: reqRecord.status },
        afterJson: { status: decision, adminNote: trimmedNote ?? null },
      },
    });
  });

  const { recipientEmail, customerName } = resolveOrderNotificationRecipient(
    reqRecord.order
  );
  if (recipientEmail && isDeliverableEmail(recipientEmail)) {
    sendAfterSalesNotificationEmail({
      toEmail: recipientEmail,
      customerName,
      orderNumber: reqRecord.order.orderNumber,
      type: reqRecord.type,
      status: decision,
      reason: reqRecord.reason,
      adminNote: trimmedNote ?? reqRecord.adminNote,
    }).catch((err) => console.error("After-sales decision email failed:", err));
  }

  revalidatePath("/admin/support");
  revalidatePath("/admin/orders");
  revalidatePath("/admin");
  revalidatePath("/orders");
  revalidatePath(`/orders/${reqRecord.order.orderNumber}`);
  await broadcastRealtimeBatch([
    { topic: "support", event: "support.updated", payload: { entityId: requestId, orderNumber: reqRecord.order.orderNumber } },
    { topic: "orders", event: "orders.updated", payload: { entityId: reqRecord.orderId, orderNumber: reqRecord.order.orderNumber } },
  ]);
  return { ok: true as const };
}
