"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/authz";
import { broadcastRealtime } from "./realtime";
import {
  DEFAULT_SELLER_SLA_NOTE,
  resellerApplicationSchema,
  type ResellerApplicationInput,
} from "@/lib/reseller-onboarding-schema";
import type { Prisma, ResellerStatus, Role } from "@prisma/client";

export type { ResellerApplicationInput };

export type ApplicationResult =
  | { ok: true; status: ResellerStatus; applicationId: string }
  | { ok: false; error: string; code?: string };

const PRESERVED_STAFF_OR_SELLER_ROLES = new Set<Role>([
  "ADMIN",
  "SUPER_ADMIN",
  "MODERATOR",
  "SUPPORT",
  "FINANCE",
  "APPROVED_RESELLER",
]);

function buildProfilePayload(
  input: Partial<ResellerApplicationInput>,
  fallback: { email: string; name: string },
  nextStatus: ResellerStatus
) {
  const gstRegistered = Boolean(input.gstRegistered);
  const cleanGstin = gstRegistered ? input.gstin?.trim().toUpperCase() || null : null;
  const cleanPan = input.panNumber?.trim().toUpperCase() || null;

  return {
    storeName: input.storeName?.trim() || input.legalName?.trim() || "Seller Store",
    legalName: input.legalName?.trim() || "Draft Business",
    contactPerson: input.contactPerson?.trim() || fallback.name || "Draft Contact",
    contactEmail: input.contactEmail?.trim() || fallback.email || "",
    contactPhone: input.contactPhone?.trim() || "",
    country: input.country?.trim() || "IN",
    businessType: input.businessType?.trim() || "Sole Proprietorship / Individual",
    gstRegistered,
    gstin: cleanGstin,
    panNumber: cleanPan,
    pickupAddressLine1: input.pickupAddressLine1?.trim() || null,
    pickupCity: input.pickupCity?.trim() || null,
    pickupState: input.pickupState?.trim() || null,
    pickupPincode: input.pickupPincode?.trim() || null,
    bankAccountHolder: input.bankAccountHolder?.trim() || null,
    bankName: input.bankName?.trim() || null,
    bankAccountNumber: input.bankAccountNumber?.trim() || null,
    bankIfscCode: input.bankIfscCode?.trim().toUpperCase() || null,
    upiId: input.upiId?.trim() || null,
    fulfillmentMode: input.fulfillmentMode ?? "reseller",
    status: nextStatus,
  };
}

async function syncResellerDocuments(
  tx: Prisma.TransactionClient,
  resellerProfileId: string,
  documents?: ResellerApplicationInput["documents"]
) {
  if (!documents || documents.length === 0) return;
  const kinds = documents.map((d) => d.kind);
  await tx.resellerDocument.deleteMany({
    where: { resellerProfileId, kind: { in: kinds } },
  });
  await tx.resellerDocument.createMany({
    data: documents.map((d) => ({
      resellerProfileId,
      kind: d.kind,
      storageKey: d.storageKey,
    })),
  });
}

/**
 * Fetch profile and status for the current session user.
 * STRICT PRIVACY REQUIREMENT: Admin `internalNotes` are NEVER exposed to the reseller.
 * Only `rejectionReason` (if REJECTED) or public status fields are returned.
 */
export async function getMyResellerStatus() {
  const session = await requireSession();
  const userId = session.user.id;

  const profile = await prisma.resellerProfile.findUnique({
    where: { userId },
    include: {
      applications: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      documents: {
        orderBy: { uploadedAt: "desc" },
      },
      statusLog: {
        orderBy: { createdAt: "desc" },
        take: 5,
      },
    },
  });

  if (!profile) {
    return { hasProfile: false as const };
  }

  const latestApp = profile.applications[0] ?? null;

  return {
    hasProfile: true as const,
    profileId: profile.id,
    role: session.user.role,
    status: profile.status,
    storeName: profile.storeName ?? profile.legalName,
    legalName: profile.legalName,
    contactPerson: profile.contactPerson,
    contactEmail: profile.contactEmail,
    contactPhone: profile.contactPhone,
    country: profile.country,
    businessType: profile.businessType,
    gstRegistered: profile.gstRegistered,
    gstin: profile.gstin,
    panNumber: profile.panNumber,
    pickupAddressLine1: profile.pickupAddressLine1,
    pickupCity: profile.pickupCity,
    pickupState: profile.pickupState,
    pickupPincode: profile.pickupPincode,
    bankAccountHolder: profile.bankAccountHolder,
    bankName: profile.bankName,
    bankAccountNumber: profile.bankAccountNumber,
    bankIfscCode: profile.bankIfscCode,
    upiId: profile.upiId,
    fulfillmentMode: profile.fulfillmentMode,
    categories: latestApp?.categories ?? [],
    monthlyVolumeEst: latestApp?.monthlyVolumeEst ?? null,
    returnPolicyNote: latestApp?.returnPolicyNote ?? DEFAULT_SELLER_SLA_NOTE,
    businessDescription: latestApp?.businessDescription ?? "",
    documents: profile.documents.map((d) => ({
      kind: d.kind,
      storageKey: d.storageKey,
    })),
    submittedAt: latestApp?.submittedAt ?? null,
    decidedAt: latestApp?.decidedAt ?? null,
    // EXPLICIT PRIVACY RULE: Only return rejectionReason if REJECTED. Never return internalNotes!
    rejectionReason: profile.status === "REJECTED" ? latestApp?.rejectionReason ?? null : null,
    updatedAt: profile.updatedAt,
  };
}

/**
 * Fetch seller operations dashboard statistics and authorization status from MongoDB.
 */
export async function getResellerDashboardData() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const userRole = session.user.role;

    const profile = await prisma.resellerProfile.findUnique({
      where: { userId },
    });

    const isAuthorized =
      profile?.status === "APPROVED" ||
      userRole === "APPROVED_RESELLER" ||
      userRole === "SUPER_ADMIN" ||
      userRole === "ADMIN";

    if (!isAuthorized) {
      return {
        isAuthorized: false,
        status: profile?.status ?? "RESELLER_APPLICANT",
        role: userRole,
        legalName: profile?.storeName ?? profile?.legalName ?? session.user.name ?? "Seller",
        activeProductsCount: 0,
        pendingProductsCount: 0,
        ordersCount: 0,
        products: [],
      };
    }

    const resellerProfileId = profile?.id;

    const [activeProductsCount, pendingProductsCount, products, ordersCount] = await Promise.all([
      resellerProfileId
        ? prisma.product.count({ where: { resellerProfileId, status: "APPROVED" } })
        : prisma.product.count({ where: { status: "APPROVED" } }),
      resellerProfileId
        ? prisma.product.count({ where: { resellerProfileId, status: "PENDING_REVIEW" } })
        : prisma.product.count({ where: { status: "PENDING_REVIEW" } }),
      resellerProfileId
        ? prisma.product.findMany({
            where: { resellerProfileId },
            include: {
              variants: { include: { inventory: true } },
            },
            take: 5,
            orderBy: { updatedAt: "desc" },
          })
        : [],
      resellerProfileId
        ? prisma.orderItem.count({ where: { resellerProfileId } })
        : 0,
    ]);

    return {
      isAuthorized: true,
      status: profile?.status ?? "APPROVED",
      role: userRole,
      legalName: profile?.storeName ?? profile?.legalName ?? session.user.name ?? "Verified Partner",
      pickupPincode: profile?.status === "APPROVED" ? profile.pickupPincode ?? "" : null,
      fulfillmentMode: profile?.fulfillmentMode ?? "reseller",
      activeProductsCount,
      pendingProductsCount,
      ordersCount,
      products: products.map((p) => {
        const variant = p.variants[0];
        return {
          id: p.id,
          title: p.title,
          sku: variant?.sku ?? "SKU-PROD",
          priceCents: variant?.priceCents ?? 0,
          availableStock: variant?.inventory?.available ?? 0,
          status: p.status,
        };
      }),
    };
  } catch (err: any) {
    return {
      isAuthorized: false,
      status: "RESELLER_APPLICANT",
      role: "CUSTOMER",
      legalName: "Seller",
      activeProductsCount: 0,
      pendingProductsCount: 0,
      ordersCount: 0,
      products: [],
      error: err.message,
    };
  }
}

/**
 * Save draft reseller application (preserves INFO_REQUESTED/DRAFT state and staff roles).
 */
export async function saveResellerApplicationDraft(
  input: Partial<ResellerApplicationInput>
): Promise<ApplicationResult> {
  try {
    const session = await requireSession();
    const userId = session.user.id;

    const existingProfile = await prisma.resellerProfile.findUnique({
      where: { userId },
    });
    if (existingProfile?.status === "APPROVED" || session.user.role === "APPROVED_RESELLER") {
      return { ok: false, error: "Your reseller account is already verified and approved." };
    }

    const nextProfileStatus: ResellerStatus =
      existingProfile?.status === "INFO_REQUESTED" ? "INFO_REQUESTED" : "DRAFT";

    const profileFields = buildProfilePayload(
      input,
      { email: session.user.email ?? "", name: session.user.name ?? "" },
      nextProfileStatus
    );

    const result = await prisma.$transaction(async (tx) => {
      const profile = await tx.resellerProfile.upsert({
        where: { userId },
        update: profileFields,
        create: {
          userId,
          ...profileFields,
        },
      });

      if (!PRESERVED_STAFF_OR_SELLER_ROLES.has(session.user.role)) {
        await tx.user.update({
          where: { id: userId },
          data: { role: "RESELLER_APPLICANT" },
        });
      }

      await syncResellerDocuments(tx, profile.id, input.documents);

      const existingApp = await tx.resellerApplication.findFirst({
        where: {
          resellerProfileId: profile.id,
          status: { in: ["DRAFT", "INFO_REQUESTED"] },
        },
        orderBy: { createdAt: "desc" },
      });

      const appData = {
        status: nextProfileStatus,
        categories: input.categories ?? [],
        monthlyVolumeEst: input.monthlyVolumeEst ?? null,
        returnPolicyNote: input.returnPolicyNote ?? DEFAULT_SELLER_SLA_NOTE,
        businessDescription: input.businessDescription ?? null,
      };

      const app = existingApp
        ? await tx.resellerApplication.update({
            where: { id: existingApp.id },
            data: appData,
          })
        : await tx.resellerApplication.create({
            data: {
              resellerProfileId: profile.id,
              ...appData,
            },
          });

      return { profile, app };
    });

    revalidatePath("/reseller");
    revalidatePath("/reseller/status");
    await broadcastRealtime("resellers", "resellers.updated", { entityId: result.app.id });
    return { ok: true, status: result.profile.status, applicationId: result.app.id };
  } catch (error: any) {
    console.error("saveResellerApplicationDraft error:", error);
    if (error?.name === "UnauthorizedError" || error?.code === "UNAUTHORIZED") {
      return { ok: false, error: error.message || "Sign in required." };
    }
    return {
      ok: false,
      error: "Unable to save draft at this time. Please try again.",
    };
  }
}

/**
 * Submit complete Flipkart/Amazon-style reseller onboarding application for admin review.
 */
export async function submitResellerApplication(
  input: ResellerApplicationInput
): Promise<ApplicationResult> {
  try {
    const session = await requireSession();
    const userId = session.user.id;

    const parsed = resellerApplicationSchema.safeParse(input);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join(" ");
      return { ok: false, error: errorMsg, code: "VALIDATION_ERROR" };
    }

    const data = parsed.data;

    const existing = await prisma.resellerProfile.findUnique({ where: { userId } });
    if (existing?.status === "APPROVED" || session.user.role === "APPROVED_RESELLER") {
      return {
        ok: false,
        error: "Your reseller account is already verified and approved. You can access your seller dashboard directly.",
      };
    }

    const profileFields = buildProfilePayload(
      data,
      { email: session.user.email ?? "", name: session.user.name ?? "" },
      "PENDING_REVIEW"
    );

    const result = await prisma.$transaction(async (tx) => {
      const previousStatus = existing?.status ?? "DRAFT";

      const profile = await tx.resellerProfile.upsert({
        where: { userId },
        update: profileFields,
        create: {
          userId,
          ...profileFields,
        },
      });

      if (!PRESERVED_STAFF_OR_SELLER_ROLES.has(session.user.role)) {
        await tx.user.update({
          where: { id: userId },
          data: { role: "RESELLER_APPLICANT" },
        });
      }

      await syncResellerDocuments(tx, profile.id, data.documents);

      const existingApp = await tx.resellerApplication.findFirst({
        where: {
          resellerProfileId: profile.id,
          status: { in: ["DRAFT", "INFO_REQUESTED"] },
        },
        orderBy: { createdAt: "desc" },
      });

      const appData = {
        status: "PENDING_REVIEW" as ResellerStatus,
        categories: data.categories,
        monthlyVolumeEst: data.monthlyVolumeEst ?? null,
        returnPolicyNote: data.returnPolicyNote || DEFAULT_SELLER_SLA_NOTE,
        businessDescription: data.businessDescription ?? null,
        submittedAt: new Date(),
      };

      const app = existingApp
        ? await tx.resellerApplication.update({
            where: { id: existingApp.id },
            data: appData,
          })
        : await tx.resellerApplication.create({
            data: {
              resellerProfileId: profile.id,
              ...appData,
            },
          });

      await tx.resellerStatusHistory.create({
        data: {
          resellerProfileId: profile.id,
          fromStatus: previousStatus,
          toStatus: "PENDING_REVIEW",
          actorUserId: userId,
          reason: "Application submitted by seller",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "reseller_application.submit",
          entityType: "ResellerApplication",
          entityId: app.id,
          beforeJson: { status: previousStatus },
          afterJson: {
            status: "PENDING_REVIEW",
            storeName: data.storeName,
            gstRegistered: data.gstRegistered,
            agreedToTerms: data.agreedToTerms,
          },
        },
      });

      return { profile, app };
    });

    revalidatePath("/admin");
    revalidatePath("/admin/resellers");
    revalidatePath("/reseller");
    revalidatePath("/reseller/status");

    await broadcastRealtime("resellers", "resellers.updated", { entityId: result.app.id });
    return { ok: true, status: result.profile.status, applicationId: result.app.id };
  } catch (error: any) {
    console.error("submitResellerApplication error:", error);
    if (error?.name === "UnauthorizedError" || error?.code === "UNAUTHORIZED") {
      return { ok: false, error: error.message || "Sign in required." };
    }
    return {
      ok: false,
      error: "Unable to submit application at this time. Please verify your details and try again.",
    };
  }
}
