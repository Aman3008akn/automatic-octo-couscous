"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import { broadcastRealtimeBatch } from "./realtime";
import { buildResellerApplicationWhere } from "@/lib/reseller-application-filters";
import type { Prisma, ResellerStatus, Role } from "@prisma/client";
import {
  sendResellerApprovalEmail,
  sendResellerRejectionEmail,
  sendResellerInfoRequestedEmail,
} from "@/lib/email";

const RESELLER_STATUS_VALUES = [
  "DRAFT",
  "PENDING_REVIEW",
  "INFO_REQUESTED",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
] as const;

const PROTECTED_SYSTEM_EMAILS = new Set([
  "admin@cartigo.local",
  "official@cartigo.admin",
]);

const RESETTABLE_SELLER_ROLES = new Set<Role>([
  "RESELLER_APPLICANT",
  "APPROVED_RESELLER",
]);

const decisionSchema = z.object({
  applicationId: z.string().length(24, "Must be a valid MongoDB ObjectId"),
  decision: z.enum(["APPROVED", "REJECTED", "INFO_REQUESTED"]),
  reason: z.string().max(2000).optional(),
  internalNotes: z.string().max(2000).optional(),
});

const deleteApplicationSchema = z.object({
  applicationId: z.string().length(24, "Must be a valid MongoDB ObjectId"),
});

const clearApplicationsSchema = z
  .object({
    statusFilter: z.enum(["ALL", ...RESELLER_STATUS_VALUES]).optional(),
    searchQuery: z.string().max(200).optional(),
  })
  .optional();

export type DecisionInput = z.infer<typeof decisionSchema>;
export type DecisionResult =
  | { ok: true }
  | { ok: false; error: string; code?: string };

export type CleanupResult =
  | { ok: true; deletedApplications: number; resetProfiles: number }
  | { ok: false; error: string; code?: string };

/**
 * Remove orphaned reseller profiles (0 remaining apps, 0 products, 0 order items)
 * and downgrade non-privileged applicant roles back to CUSTOMER.
 */
async function cleanupEmptyResellerProfiles(
  tx: Prisma.TransactionClient,
  profileIds: string[]
): Promise<{ deletedProfiles: number; resetUsers: number }> {
  const uniqueIds = Array.from(new Set(profileIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { deletedProfiles: 0, resetUsers: 0 };
  }

  const [remainingApps, linkedProducts, linkedOrderItems, profiles] =
    await Promise.all([
      tx.resellerApplication.findMany({
        where: { resellerProfileId: { in: uniqueIds } },
        select: { resellerProfileId: true },
      }),
      tx.product.findMany({
        where: { resellerProfileId: { in: uniqueIds } },
        select: { resellerProfileId: true },
      }),
      tx.orderItem.findMany({
        where: { resellerProfileId: { in: uniqueIds } },
        select: { resellerProfileId: true },
      }),
      tx.resellerProfile.findMany({
        where: { id: { in: uniqueIds } },
        include: { user: { select: { id: true, email: true, role: true } } },
      }),
    ]);

  const busyProfileIds = new Set<string>([
    ...remainingApps.map((a) => a.resellerProfileId),
    ...linkedProducts.map((p) => p.resellerProfileId),
    ...linkedOrderItems.map((o) => o.resellerProfileId),
  ]);

  const removableProfiles = profiles.filter(
    (profile) =>
      !busyProfileIds.has(profile.id) &&
      !PROTECTED_SYSTEM_EMAILS.has(profile.user.email.toLowerCase())
  );

  if (removableProfiles.length === 0) {
    return { deletedProfiles: 0, resetUsers: 0 };
  }

  const removableProfileIds = removableProfiles.map((p) => p.id);
  const resetUserIds = removableProfiles
    .filter((p) => RESETTABLE_SELLER_ROLES.has(p.user.role))
    .map((p) => p.user.id);

  // Clean dependent profile child records explicitly so MongoDB deletes leave no orphans
  await Promise.all([
    tx.resellerDocument.deleteMany({
      where: { resellerProfileId: { in: removableProfileIds } },
    }),
    tx.resellerStatusHistory.deleteMany({
      where: { resellerProfileId: { in: removableProfileIds } },
    }),
  ]);

  await tx.resellerProfile.deleteMany({
    where: { id: { in: removableProfileIds } },
  });

  if (resetUserIds.length > 0) {
    await tx.user.updateMany({
      where: { id: { in: resetUserIds } },
      data: { role: "CUSTOMER" },
    });
  }

  return {
    deletedProfiles: removableProfileIds.length,
    resetUsers: resetUserIds.length,
  };
}

/**
 * Decide a pending reseller application. Reference implementation for the
 * "server validates even though the UI already validated" + "audit every
 * state change" + "wrap multi-row mutation in a transaction" patterns that
 * repeat throughout the moderation and admin-decision requirements.
 */
export async function decideResellerApplication(
  input: DecisionInput
): Promise<DecisionResult> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid request.", code: "VALIDATION_ERROR" };
  }

  let session;
  try {
    session = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return { ok: false, error: "Not authorized. Admin privileges required.", code: "FORBIDDEN" };
  }

  const { applicationId, decision, reason, internalNotes } = parsed.data;

  const application = await prisma.resellerApplication.findUnique({
    where: { id: applicationId },
    include: {
      resellerProfile: {
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      },
    },
  });
  if (!application) {
    return { ok: false, error: "Application not found.", code: "NOT_FOUND" };
  }
  // Allow admins to revise or update status decisions (e.g. undo accidental rejection)


  const profileStatus: ResellerStatus = decision;
  const actorUserId = (session.user as { id: string }).id;

  await prisma.$transaction(async (tx) => {
    await tx.resellerApplication.update({
      where: { id: applicationId },
      data: {
        status: decision,
        decidedAt: new Date(),
        decidedByUserId: actorUserId,
        rejectionReason: decision === "REJECTED" ? reason ?? null : null,
        internalNotes: internalNotes ?? application.internalNotes,
      },
    });

    await tx.resellerProfile.update({
      where: { id: application.resellerProfileId },
      data: { status: profileStatus },
    });

      if (decision === "APPROVED") {
        const userToUpdate = await tx.user.findUnique({
          where: { id: application.resellerProfile.userId },
        });
        if (userToUpdate && !["ADMIN", "SUPER_ADMIN"].includes(userToUpdate.role)) {
          await tx.user.update({
            where: { id: application.resellerProfile.userId },
            data: { role: "APPROVED_RESELLER" },
          });
        }

      // Automatically list all products of this reseller when approved
      await tx.product.updateMany({
        where: { resellerProfileId: application.resellerProfileId },
        data: { status: "APPROVED" },
      });
    } else if (decision === "REJECTED" || decision === "INFO_REQUESTED") {
      await tx.product.updateMany({
        where: { resellerProfileId: application.resellerProfileId },
        data: { status: "PENDING_REVIEW" },
      });
    }

    await tx.resellerStatusHistory.create({
      data: {
        resellerProfileId: application.resellerProfileId,
        fromStatus: application.resellerProfile.status,
        toStatus: profileStatus,
        actorUserId,
        reason: reason ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: `reseller_application.${decision.toLowerCase()}`,
        entityType: "ResellerApplication",
        entityId: applicationId,
        beforeJson: { status: application.status },
        afterJson: { status: decision },
      },
    });
  });

  // Automated Email Dispatch to Retailer
  // Kept out of the transaction so notification hiccups can never roll back the DB decision.
  const targetEmail = application.resellerProfile.contactEmail || application.resellerProfile.user?.email;
  const recipientName = application.resellerProfile.contactPerson || application.resellerProfile.user?.name || "Retailer Partner";
  const businessName = application.resellerProfile.legalName || "Your Store";

  if (targetEmail) {
    if (decision === "APPROVED") {
      sendResellerApprovalEmail({
        toEmail: targetEmail,
        recipientName,
        businessName,
      }).catch((err) => {
        console.error(`[Reseller Decision] Failed to send approval email to ${targetEmail}:`, err);
      });
    } else if (decision === "REJECTED") {
      sendResellerRejectionEmail({
        toEmail: targetEmail,
        recipientName,
        businessName,
        reason: reason || undefined,
      }).catch((err) => {
        console.error(`[Reseller Decision] Failed to send rejection email to ${targetEmail}:`, err);
      });
    } else if (decision === "INFO_REQUESTED") {
      sendResellerInfoRequestedEmail({
        toEmail: targetEmail,
        recipientName,
        businessName,
        reason: reason || undefined,
      }).catch((err) => {
        console.error(`[Reseller Decision] Failed to send info requested email to ${targetEmail}:`, err);
      });
    }
  }

  revalidatePath("/admin");
  revalidatePath("/admin/resellers");
  await broadcastRealtimeBatch([
    { topic: "resellers", event: "resellers.updated", payload: { entityId: applicationId } },
    { topic: "catalog", event: "catalog.updated" },
  ]);
  return { ok: true };
}

async function runApplicationCleanup(options: {
  actorUserId: string;
  appIds: string[];
  profileIds: string[];
  auditAction: string;
  auditEntityId: string;
  beforeJson: Prisma.InputJsonValue;
}): Promise<{ deletedApplications: number; resetProfiles: number }> {
  const { actorUserId, appIds, profileIds, auditAction, auditEntityId, beforeJson } = options;

  const summary = await prisma.$transaction(
    async (tx) => {
      await tx.resellerApplication.deleteMany({
        where: { id: { in: appIds } },
      });

      const { deletedProfiles, resetUsers } = await cleanupEmptyResellerProfiles(
        tx,
        profileIds
      );

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: auditAction,
          entityType: "ResellerApplication",
          entityId: auditEntityId,
          beforeJson,
          afterJson: {
            deletedApplications: appIds.length,
            deletedProfiles,
            resetUsers,
          },
        },
      });

      return { deletedApplications: appIds.length, resetProfiles: deletedProfiles };
    },
    { maxWait: 5000, timeout: 15000 }
  );

  revalidatePath("/admin");
  revalidatePath("/admin/resellers");
  revalidatePath("/account");
  await broadcastRealtimeBatch([
    { topic: "resellers", event: "resellers.updated" },
    { topic: "catalog", event: "catalog.updated" },
  ]);

  return summary;
}

/**
 * Delete a single reseller application and clean up its empty applicant profile.
 */
export async function deleteResellerApplication(input: {
  applicationId: string;
}): Promise<CleanupResult> {
  const parsed = deleteApplicationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid application ID.", code: "VALIDATION_ERROR" };
  }

  let session;
  try {
    session = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return { ok: false, error: "Not authorized. Admin privileges required.", code: "FORBIDDEN" };
  }

  try {
    const application = await prisma.resellerApplication.findUnique({
      where: { id: parsed.data.applicationId },
      include: {
        resellerProfile: {
          select: { id: true, legalName: true, contactEmail: true },
        },
      },
    });

    if (!application) {
      return { ok: false, error: "Application not found.", code: "NOT_FOUND" };
    }

    const summary = await runApplicationCleanup({
      actorUserId: (session.user as { id: string }).id,
      appIds: [application.id],
      profileIds: [application.resellerProfileId],
      auditAction: "reseller_application.delete",
      auditEntityId: application.id,
      beforeJson: {
        status: application.status,
        legalName: application.resellerProfile.legalName,
        contactEmail: application.resellerProfile.contactEmail,
      },
    });

    return { ok: true, ...summary };
  } catch (error) {
    console.error("deleteResellerApplication error:", error);
    return { ok: false, error: "Failed to delete application form." };
  }
}

/**
 * Clear matching reseller applications (or all applications) and reset empty applicant profiles.
 */
export async function clearResellerApplications(input?: {
  statusFilter?: ResellerStatus | "ALL";
  searchQuery?: string;
}): Promise<CleanupResult> {
  const parsed = clearApplicationsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid filter options.", code: "VALIDATION_ERROR" };
  }

  let session;
  try {
    session = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return { ok: false, error: "Not authorized. Admin privileges required.", code: "FORBIDDEN" };
  }

  try {
    const statusFilter = parsed.data?.statusFilter ?? "ALL";
    const searchQuery = parsed.data?.searchQuery;
    const whereClause = buildResellerApplicationWhere(statusFilter, searchQuery);

    const matchingApps = await prisma.resellerApplication.findMany({
      where: whereClause,
      select: { id: true, resellerProfileId: true, status: true },
    });

    if (matchingApps.length === 0) {
      return { ok: true, deletedApplications: 0, resetProfiles: 0 };
    }

    const summary = await runApplicationCleanup({
      actorUserId: (session.user as { id: string }).id,
      appIds: matchingApps.map((a) => a.id),
      profileIds: matchingApps.map((a) => a.resellerProfileId),
      auditAction: "reseller_application.bulk_clear",
      auditEntityId: "bulk",
      beforeJson: {
        count: matchingApps.length,
        statusFilter,
        searchQuery: searchQuery?.trim() || null,
      },
    });

    return { ok: true, ...summary };
  } catch (error) {
    console.error("clearResellerApplications error:", error);
    return { ok: false, error: "Failed to clear reseller applications." };
  }
}
