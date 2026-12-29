"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireSession } from "@/lib/authz";
import { broadcastRealtimeBatch } from "./realtime";
import { hasPickupPin, PIN_PATTERN, quoteDelivery } from "./shipping";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;
const OFFICIAL_STORE_EMAILS = ["official@cartygo.admin", "official@cartigo.admin"];

// Estimates only. At order creation getCart reads the actual sellers and reprices from scratch.
export async function estimateDelivery(pin: string, sellers: string[]) {
  if (!PIN_PATTERN.test(pin) || !Array.isArray(sellers) || sellers.length > 100 ||
      !sellers.every((id) => typeof id === "string" && OBJECT_ID_PATTERN.test(id))) {
    throw new Error("Invalid delivery request.");
  }
  await requireSession();
  const ids = [...new Set(sellers)];
  const origins = await prisma.resellerProfile.findMany({
    where: { id: { in: ids }, status: "APPROVED" },
    select: { pickupPincode: true },
  });
  if (origins.length !== ids.length) throw new Error("Seller availability changed.");
  return quoteDelivery(origins.map((seller) => seller.pickupPincode), pin, false);
}

async function updateApprovedPickupPin(
  where: { userId: string } | { id: string },
  pin: string,
  actorUserId?: string,
) {
  if (typeof pin !== "string" || !hasPickupPin(pin)) {
    return { ok: false, error: "Enter a six-digit pickup PIN in our delivery directory." } as const;
  }
  const result = await prisma.resellerProfile.updateMany({
    where: { ...where, status: "APPROVED" },
    data: { pickupPincode: pin },
  });
  if (!result.count) return { ok: false, error: "An approved seller profile is required." } as const;
  if (actorUserId && "id" in where) {
    await prisma.auditLog.create({
      data: {
        actorUserId,
        action: "reseller.pickup_pin_updated",
        entityType: "ResellerProfile",
        entityId: where.id,
        afterJson: { pickupPincode: pin },
      },
    });
  }
  revalidatePath("/reseller/dashboard");
  revalidatePath("/admin/catalog");
  revalidatePath("/admin/resellers");
  revalidatePath("/cart");
  revalidatePath("/checkout");
  await broadcastRealtimeBatch([
    { topic: "resellers", event: "resellers.updated" },
    { topic: "catalog", event: "catalog.updated" },
  ]);
  return { ok: true } as const;
}

export async function savePickupPin(pin: string) {
  const { user } = await requireSession();
  return updateApprovedPickupPin({ userId: user.id }, pin);
}

async function findOfficialStoreProfile() {
  return prisma.resellerProfile.findFirst({
    where: { user: { email: { in: OFFICIAL_STORE_EMAILS } }, status: "APPROVED" },
    select: { id: true, pickupPincode: true },
  });
}

export async function getOfficialPickupPin() {
  await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const profile = await findOfficialStoreProfile();
  return profile?.pickupPincode ?? "";
}

export async function saveOfficialPickupPin(pin: string) {
  const { user } = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const profile = await findOfficialStoreProfile();
  if (!profile) {
    return { ok: false, error: "Official store profile not found. Create a catalog product first." } as const;
  }
  return updateApprovedPickupPin({ id: profile.id }, pin, user.id);
}

export async function saveResellerPickupPinForAdmin(resellerProfileId: string, pin: string) {
  const { user } = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  if (typeof resellerProfileId !== "string" || !OBJECT_ID_PATTERN.test(resellerProfileId)) {
    return { ok: false, error: "Invalid seller profile." } as const;
  }
  return updateApprovedPickupPin({ id: resellerProfileId }, pin, user.id);
}
