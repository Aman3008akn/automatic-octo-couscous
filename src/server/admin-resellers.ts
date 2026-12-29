"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import { buildResellerApplicationWhere } from "@/lib/reseller-application-filters";
import type { ResellerStatus } from "@prisma/client";

/**
 * Fetch reseller applications for admin review queue with filtering and search.
 */
export async function getAdminResellerApplications(statusFilter?: ResellerStatus | "ALL", searchQuery?: string) {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN"]);

    const whereClause = buildResellerApplicationWhere(statusFilter, searchQuery);

    const applications = await prisma.resellerApplication.findMany({
      where: whereClause,
      include: {
        resellerProfile: {
          include: {
            user: {
              select: { id: true, email: true, name: true, createdAt: true },
            },
            statusLog: {
              orderBy: { createdAt: "desc" },
              take: 10,
            },
            documents: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return applications.map((app) => ({
      id: app.id,
      status: app.status,
      categories: app.categories,
      monthlyVolumeEst: app.monthlyVolumeEst,
      returnPolicyNote: app.returnPolicyNote,
      businessDescription: app.businessDescription,
      submittedAt: app.submittedAt,
      decidedAt: app.decidedAt,
      rejectionReason: app.rejectionReason,
      internalNotes: app.internalNotes,
      createdAt: app.createdAt,
      profile: {
        id: app.resellerProfile.id,
        storeName: app.resellerProfile.storeName,
        legalName: app.resellerProfile.legalName,
        contactPerson: app.resellerProfile.contactPerson,
        contactEmail: app.resellerProfile.contactEmail,
        contactPhone: app.resellerProfile.contactPhone,
        country: app.resellerProfile.country,
        businessType: app.resellerProfile.businessType,
        gstRegistered: app.resellerProfile.gstRegistered,
        gstin: app.resellerProfile.gstin,
        panNumber: app.resellerProfile.panNumber,
        pickupAddressLine1: app.resellerProfile.pickupAddressLine1,
        pickupCity: app.resellerProfile.pickupCity,
        pickupState: app.resellerProfile.pickupState,
        pickupPincode: app.resellerProfile.pickupPincode,
        bankAccountHolder: app.resellerProfile.bankAccountHolder,
        bankName: app.resellerProfile.bankName,
        bankAccountNumber: app.resellerProfile.bankAccountNumber,
        bankIfscCode: app.resellerProfile.bankIfscCode,
        upiId: app.resellerProfile.upiId,
        fulfillmentMode: app.resellerProfile.fulfillmentMode,
        status: app.resellerProfile.status,
        user: app.resellerProfile.user,
        statusLog: app.resellerProfile.statusLog,
        documents: app.resellerProfile.documents,
      },
    }));
  } catch (error: any) {
    if (error?.code === "FORBIDDEN" || error?.code === "UNAUTHORIZED" || error?.name === "ForbiddenError" || error?.name === "UnauthorizedError") {
      throw error;
    }
    console.error("Error in getAdminResellerApplications:", error);
    throw new Error("Unable to load reseller applications from database.");
  }
}

/**
 * Fetch all approved seller profiles (including direct/seeded/official partners without application forms)
 * so admins can inspect details and configure pickup PIN codes.
 */
export async function getApprovedResellersAdmin() {
  await requireRole(["ADMIN", "SUPER_ADMIN"]);

  const profiles = await prisma.resellerProfile.findMany({
    where: { status: "APPROVED" },
    include: {
      user: { select: { email: true, role: true } },
      _count: { select: { products: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return profiles.map((p) => ({
    id: p.id,
    storeName: p.storeName,
    legalName: p.legalName,
    contactPerson: p.contactPerson,
    contactEmail: p.contactEmail || p.user.email,
    contactPhone: p.contactPhone,
    pickupAddressLine1: p.pickupAddressLine1,
    pickupCity: p.pickupCity,
    pickupState: p.pickupState,
    pickupPincode: p.pickupPincode ?? "",
    fulfillmentMode: p.fulfillmentMode,
    productsCount: p._count.products,
    userRole: p.user.role,
  }));
}
