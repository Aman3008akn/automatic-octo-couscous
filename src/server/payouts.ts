"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import { broadcastRealtime } from "./realtime";

export type PayoutActionResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Get financial payout overview for the signed-in approved reseller.
 */
export async function getResellerPayoutOverview() {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;

  const profile = await prisma.resellerProfile.findUnique({
    where: { userId },
  });

  const resellerProfileId = profile?.id ?? (await prisma.resellerProfile.findFirst())?.id;
  if (!resellerProfileId) {
    return {
      grossSalesCents: 0,
      platformFeeCents: 0,
      netEarningsCents: 0,
      paidOutCents: 0,
      availableCents: 0,
      payouts: [],
    };
  }

  // Calculate gross sales & commission snapshots from completed order items
  const items = await prisma.orderItem.findMany({
    where: { resellerProfileId },
  });

  let grossSalesCents = 0;
  let platformFeeCents = 0;

  for (const item of items) {
    const lineGross = item.unitPriceCentsSnap * item.quantity;
    grossSalesCents += lineGross;
    platformFeeCents += item.commissionCentsSnap;
  }

  const netEarningsCents = grossSalesCents - platformFeeCents;

  // Fetch payout requests by this user and reconcile admin approvals by reference/entityId
  const payoutLogs = await prisma.auditLog.findMany({
    where: {
      entityType: "Payout",
      actorUserId: userId,
    },
    orderBy: { createdAt: "desc" },
  });

  const requestRefs = payoutLogs.map((log) => log.entityId);
  const processedLogs = requestRefs.length
    ? await prisma.auditLog.findMany({
        where: {
          entityType: "Payout",
          entityId: { in: requestRefs },
          action: "payout.processed",
        },
        select: { entityId: true, afterJson: true },
      })
    : [];

  const processedRefs = new Set<string>(processedLogs.map((l) => l.entityId));
  for (const log of processedLogs) {
    const after = (log.afterJson as { reference?: string } | null) ?? {};
    if (after.reference) processedRefs.add(after.reference);
  }

  let paidOutCents = 0;
  const seenRefs = new Set<string>();
  const payouts: {
    id: string;
    amountCents: number;
    status: string;
    reference: string;
    createdAt: Date;
  }[] = [];

  for (const log of payoutLogs) {
    const after = (log.afterJson as { amountCents?: number; status?: string; reference?: string }) ?? {};
    const reference = after.reference ?? log.entityId;
    if (seenRefs.has(reference)) continue;
    seenRefs.add(reference);

    const isProcessed =
      log.action === "payout.processed" ||
      after.status === "PROCESSED" ||
      processedRefs.has(log.entityId) ||
      processedRefs.has(reference);
    const amountCents = after.amountCents ?? 0;
    if (isProcessed) {
      paidOutCents += amountCents;
    }
    payouts.push({
      id: log.id,
      amountCents,
      status: isProcessed ? "PROCESSED" : after.status ?? "PENDING",
      reference,
      createdAt: log.createdAt,
    });
  }

  const availableCents = Math.max(0, netEarningsCents - paidOutCents);

  return {
    grossSalesCents,
    platformFeeCents,
    netEarningsCents,
    paidOutCents,
    availableCents,
    payouts,
  };
}

/**
 * Reseller requests payout disbursement of available funds.
 */
export async function requestResellerPayout(amountCents: number): Promise<PayoutActionResult> {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;

  if (amountCents <= 0) {
    return { ok: false, error: "Disbursement amount must be greater than zero." };
  }

  const overview = await getResellerPayoutOverview();
  if (amountCents > overview.availableCents) {
    return { ok: false, error: "Requested amount exceeds available net earnings balance." };
  }

  try {
    const ref = `PO-${Date.now().toString().slice(-6)}`;

    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: "payout.request",
        entityType: "Payout",
        entityId: ref,
        afterJson: { amountCents, status: "PENDING", reference: ref },
      },
    });

    await broadcastRealtime("resellers", "payouts.updated", { entityId: ref });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Fetch pending reseller payout requests for finance admin console.
 */
export async function getAdminPayoutQueue() {
  await requireRole(["FINANCE", "ADMIN", "SUPER_ADMIN"]);

  const logs = await prisma.auditLog.findMany({
    where: { entityType: "Payout" },
    include: {
      actor: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const processedRefs = new Set<string>();
  for (const log of logs) {
    const after = (log.afterJson as { status?: string; reference?: string }) ?? {};
    if (after.status === "PROCESSED" || log.action === "payout.processed") {
      processedRefs.add(after.reference ?? log.entityId);
    }
  }

  const seenRefs = new Set<string>();
  const queue: {
    id: string;
    entityId: string;
    amountCents: number;
    status: string;
    reference: string;
    actorName: string;
    createdAt: Date;
  }[] = [];

  for (const log of logs) {
    const after = (log.afterJson as { amountCents?: number; status?: string; reference?: string }) ?? {};
    const reference = after.reference ?? log.entityId;
    if (seenRefs.has(reference)) continue;
    seenRefs.add(reference);

    const isProcessed = processedRefs.has(reference);
    const requestLog = isProcessed
      ? logs.find((item) => {
          const itemAfter = (item.afterJson as { reference?: string }) ?? {};
          return (itemAfter.reference ?? item.entityId) === reference && item.action === "payout.request";
        }) ?? log
      : log;

    queue.push({
      id: log.id,
      entityId: log.entityId,
      amountCents: after.amountCents ?? 0,
      status: isProcessed ? "PROCESSED" : after.status ?? "PENDING",
      reference,
      actorName: requestLog.actor?.name || requestLog.actor?.email || "Reseller",
      createdAt: requestLog.createdAt,
    });
  }

  return queue;
}

/**
 * Finance admin approves payout disbursement.
 */
export async function processAdminPayout(auditLogId: string): Promise<PayoutActionResult> {
  const session = await requireRole(["FINANCE", "ADMIN", "SUPER_ADMIN"]);
  const userId = session.user.id;

  const log = await prisma.auditLog.findUnique({ where: { id: auditLogId } });
  if (!log) {
    return { ok: false, error: "Payout record not found." };
  }

  const after = (log.afterJson as { amountCents?: number; reference?: string }) ?? {};
  const existingProcessed = await prisma.auditLog.findFirst({
    where: {
      entityType: "Payout",
      entityId: log.entityId,
      action: "payout.processed",
    },
    select: { id: true },
  });
  if (existingProcessed) {
    return { ok: false, error: "This payout has already been processed." };
  }

  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: "payout.processed",
        entityType: "Payout",
        entityId: log.entityId,
        afterJson: { amountCents: after.amountCents, status: "PROCESSED", reference: after.reference },
      },
    });

    await broadcastRealtime("resellers", "payouts.updated", { entityId: log.entityId });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
