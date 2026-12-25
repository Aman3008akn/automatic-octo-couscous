import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { OrderStatus, Prisma } from "@prisma/client";

/**
 * Verify that an order has passed pre-delivery quality inspection before dispatch/delivery.
 */
export function requiresPreDeliveryQualityCheck(
  toStatus: OrderStatus,
  qualityCheckedAt?: Date | null
): boolean {
  return (toStatus === "SHIPPED" || toStatus === "DELIVERED") && !qualityCheckedAt;
}

/**
 * Restore inventory availability and release reserved units when an order is cancelled.
 */
export async function restoreOrderStockInTx(
  tx: Prisma.TransactionClient,
  orderId: string
) {
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: { variantId: true, quantity: true },
  });
  if (items.length === 0) return;

  const variantIds = Array.from(new Set(items.map((i) => i.variantId)));
  const inventories = await tx.inventory.findMany({
    where: { variantId: { in: variantIds } },
    select: { variantId: true, reserved: true },
  });
  const invMap = new Map(inventories.map((inv) => [inv.variantId, inv.reserved]));

  const qtyByVariant = new Map<string, number>();
  for (const item of items) {
    qtyByVariant.set(
      item.variantId,
      (qtyByVariant.get(item.variantId) ?? 0) + item.quantity
    );
  }

  await Promise.all(
    Array.from(qtyByVariant.entries()).map(([variantId, qty]) => {
      const currentReserved = invMap.get(variantId);
      if (currentReserved === undefined) return Promise.resolve();
      const decReserved = Math.min(currentReserved, qty);
      return tx.inventory.update({
        where: { variantId },
        data: {
          available: { increment: qty },
          ...(decReserved > 0 ? { reserved: { decrement: decReserved } } : {}),
        },
      });
    })
  );
}

/**
 * Revalidate all customer, seller, and admin pages displaying an order.
 */
export function revalidateOrderPaths(orderNumber?: string) {
  revalidatePath("/orders");
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/support");
  revalidatePath("/reseller/orders");
  revalidatePath("/support");
  if (orderNumber) {
    revalidatePath(`/orders/${orderNumber}`);
  }
}

/** Ensure caller as an APPROVED_RESELLER owns at least one item in the order. */
export async function assertResellerOrderOwnership(
  orderId: string,
  userId: string,
  role: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (role !== "APPROVED_RESELLER") return { ok: true };
  const profile = await prisma.resellerProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile) {
    return { ok: false, error: "Reseller profile not found." };
  }
  const match = await prisma.orderItem.findFirst({
    where: { orderId, resellerProfileId: profile.id },
    select: { id: true },
  });
  if (!match) {
    return { ok: false, error: "You are not authorized to update this order." };
  }
  return { ok: true };
}
