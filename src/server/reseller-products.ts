"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authz";
import type { ProductStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { broadcastRealtime } from "./realtime";

const productInputSchema = z.object({
  productId: z.string().optional(),
  categoryId: z.string().min(1, "Category is required."),
  title: z.string().min(3, "Title must be at least 3 characters."),
  description: z.string().min(10, "Description must be at least 10 characters."),
  brand: z.string().optional(),
  condition: z.string().optional(),
  imageUrl: z.string().url("Valid image URL required.").or(z.string().min(1)),
  sku: z.string().min(3, "SKU is required."),
  optionsJson: z.record(z.string()).optional(),
  priceCents: z.number().int().positive("Price must be greater than zero."),
  compareAtCents: z.number().int().positive().optional(),
  inventoryCount: z.number().int().min(0, "Inventory must be zero or positive."),
  status: z.enum(["APPROVED", "UNPUBLISHED", "DRAFT"]).optional(),
});

export type ProductInput = z.infer<typeof productInputSchema>;

export type ProductActionResult =
  | { ok: true; productId: string; status: ProductStatus }
  | { ok: false; error: string; code?: string };

/**
 * Fetch catalog products belonging to the logged-in approved reseller.
 */
export async function getMyResellerProducts() {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;

  const profile = await prisma.resellerProfile.findUnique({
    where: { userId },
  });

  if (!profile && session.user.role === "APPROVED_RESELLER") {
    return [];
  }

  const resellerProfileId = profile?.id;

  const products = await prisma.product.findMany({
    where: resellerProfileId ? { resellerProfileId } : {},
    include: {
      category: true,
      images: { orderBy: { sortOrder: "asc" } },
      variants: {
        include: { inventory: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return products.map((p) => {
    const mainVariant = p.variants[0];
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      brand: p.brand,
      condition: p.condition,
      status: p.status,
      rejectionReason: p.rejectionReason,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      categoryName: p.category.name,
      mainImage: p.images[0]?.url ?? null,
      sku: mainVariant?.sku ?? "N/A",
      priceCents: mainVariant?.priceCents ?? 0,
      availableStock: mainVariant?.inventory?.available ?? 0,
    };
  });
}

async function resolveCategoryId(rawIdOrSlug?: string): Promise<string> {
  if (rawIdOrSlug) {
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(rawIdOrSlug);
    if (isObjectId) {
      const byId = await prisma.category.findUnique({ where: { id: rawIdOrSlug } });
      if (byId) return byId.id;
    }
    const bySlug = await prisma.category.findUnique({ where: { slug: rawIdOrSlug } });
    if (bySlug) return bySlug.id;
  }
  const fallback = await prisma.category.findFirst();
  if (!fallback) {
    const created = await prisma.category.create({
      data: { slug: "general", name: "General" },
    });
    return created.id;
  }
  return fallback.id;
}

/**
 * Save draft product listing.
 */
export async function saveProductDraft(input: Partial<ProductInput>): Promise<ProductActionResult> {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;
  const isReseller = session.user.role === "APPROVED_RESELLER";
  const isAdminOrSuper = session.user.role === "SUPER_ADMIN" || session.user.role === "ADMIN";

  let profile = await prisma.resellerProfile.findUnique({
    where: { userId },
  });

  if (isAdminOrSuper) {
    if (!profile) {
      profile = await prisma.resellerProfile.create({
        data: {
          userId,
          legalName: session.user.name || "Cartygo Official",
          contactPerson: session.user.name || "Admin",
          contactEmail: session.user.email,
          contactPhone: "000-000-0000",
          country: "US",
          businessType: "Company",
          fulfillmentMode: "cartygo",
          status: "APPROVED",
        },
      });
    } else if (profile.status !== "APPROVED" || !profile.legalName?.trim()) {
      profile = await prisma.resellerProfile.update({
        where: { id: profile.id },
        data: {
          status: "APPROVED",
          legalName: profile.legalName?.trim() || session.user.name || "Cartygo Official",
        },
      });
    }
  } else if (!profile && isReseller) {
    return { ok: false, error: "Approved reseller profile required." };
  }

  const resellerProfileId = profile?.id ?? (await prisma.resellerProfile.findFirst())?.id;
  if (!resellerProfileId) {
    return { ok: false, error: "No reseller profile found." };
  }

  const categoryId = await resolveCategoryId(input.categoryId);

  const title = input.title || "Draft Product Title";
  const slug = `draft-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const sku = input.sku || `SKU-${Date.now()}`;
  const priceCents = input.priceCents ?? 1999;
  const inventoryCount = input.inventoryCount ?? 10;

  try {
    const product = await prisma.$transaction(async (tx) => {
      let prod;
      if (input.productId) {
        // Strict ownership check: prevent editing products belonging to other resellers
        const existing = await tx.product.findUnique({
          where: { id: input.productId },
        });

        if (!existing) {
          throw new Error("Product not found.");
        }

        if (isReseller && existing.resellerProfileId !== profile?.id) {
          throw new Error("Unauthorized: You do not own this product.");
        }

        prod = await tx.product.update({
          where: { id: input.productId },
          data: {
            categoryId,
            title,
            description: input.description || "Draft description",
            brand: input.brand ?? null,
            condition: input.condition ?? "New",
            status: "DRAFT",
          },
        });
      } else {
        prod = await tx.product.create({
          data: {
            resellerProfileId,
            categoryId,
            slug,
            title,
            description: input.description || "Draft description",
            brand: input.brand ?? null,
            condition: input.condition ?? "New",
            status: "DRAFT",
          },
        });
      }

      // Upsert Image
      if (input.imageUrl) {
        await tx.productImage.deleteMany({ where: { productId: prod.id } });
        await tx.productImage.create({
          data: {
            productId: prod.id,
            url: input.imageUrl,
            sortOrder: 0,
          },
        });
      }

      // Upsert Variant & Inventory
      const existingVariant = await tx.productVariant.findFirst({ where: { productId: prod.id } });
      let variant;
      if (existingVariant) {
        variant = await tx.productVariant.update({
          where: { id: existingVariant.id },
          data: {
            priceCents,
            compareAtCents: input.compareAtCents ?? null,
          },
        });
      } else {
        variant = await tx.productVariant.create({
          data: {
            productId: prod.id,
            sku,
            optionsJson: input.optionsJson ?? { condition: "New" },
            priceCents,
            compareAtCents: input.compareAtCents ?? null,
          },
        });
      }

      await tx.inventory.upsert({
        where: { variantId: variant.id },
        update: { available: inventoryCount },
        create: { variantId: variant.id, available: inventoryCount },
      });

      return prod;
    });

    return { ok: true, productId: product.id, status: product.status };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Submit product for admin moderation review.
 */
export async function submitProductForReview(input: ProductInput): Promise<ProductActionResult> {
  const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
  const userId = session.user.id;
  const isReseller = session.user.role === "APPROVED_RESELLER";
  const isAdminOrSuper = session.user.role === "SUPER_ADMIN" || session.user.role === "ADMIN";

  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join(" "), code: "VALIDATION_ERROR" };
  }

  const data = parsed.data;

  let profile = await prisma.resellerProfile.findUnique({
    where: { userId },
  });

  if (isAdminOrSuper) {
    if (!profile) {
      profile = await prisma.resellerProfile.create({
        data: {
          userId,
          legalName: session.user.name || "Cartygo Official",
          contactPerson: session.user.name || "Admin",
          contactEmail: session.user.email,
          contactPhone: "000-000-0000",
          country: "US",
          businessType: "Company",
          fulfillmentMode: "cartygo",
          status: "APPROVED",
        },
      });
    } else if (profile.status !== "APPROVED" || !profile.legalName?.trim()) {
      profile = await prisma.resellerProfile.update({
        where: { id: profile.id },
        data: {
          status: "APPROVED",
          legalName: profile.legalName?.trim() || session.user.name || "Cartygo Official",
        },
      });
    }
  } else if (isReseller && !profile) {
    return { ok: false, error: "Approved reseller profile required to submit products." };
  }

  const resellerProfileId = profile?.id ?? (await prisma.resellerProfile.findFirst())?.id;
  if (!resellerProfileId) {
    return { ok: false, error: "Approved reseller profile required to submit products." };
  }

  const categoryId = await resolveCategoryId(data.categoryId);

  // Generate unique clean slug
  const baseSlug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const slug = `${baseSlug}-${Date.now().toString().slice(-6)}`;

  const targetStatus: ProductStatus = isAdminOrSuper ? (data.status || "APPROVED") : (data.status || "APPROVED");

  try {
    const product = await prisma.$transaction(async (tx) => {
      let prod;
      if (data.productId) {
        // Strict ownership check: prevent submitting products belonging to other resellers
        const existing = await tx.product.findUnique({
          where: { id: data.productId },
        });

        if (!existing) {
          throw new Error("Product not found.");
        }

        if (isReseller && existing.resellerProfileId !== profile?.id) {
          throw new Error("Unauthorized: You do not own this product.");
        }

        prod = await tx.product.update({
          where: { id: data.productId },
          data: {
            categoryId,
            title: data.title,
            description: data.description,
            brand: data.brand ?? null,
            condition: data.condition ?? "New",
            status: targetStatus,
          },
        });
      } else {
        prod = await tx.product.create({
          data: {
            resellerProfileId,
            categoryId,
            slug,
            title: data.title,
            description: data.description,
            brand: data.brand ?? null,
            condition: data.condition ?? "New",
            status: targetStatus,
          },
        });
      }

      // Re-create Image
      await tx.productImage.deleteMany({ where: { productId: prod.id } });
      await tx.productImage.create({
        data: {
          productId: prod.id,
          url: data.imageUrl,
          altText: data.title,
          sortOrder: 0,
        },
      });

      // Upsert Variant & Inventory
      const existingVariant = await tx.productVariant.findFirst({ where: { productId: prod.id } });
      let variant;
      if (existingVariant) {
        variant = await tx.productVariant.update({
          where: { id: existingVariant.id },
          data: {
            sku: data.sku,
            optionsJson: data.optionsJson ?? { condition: data.condition || "New" },
            priceCents: data.priceCents,
            compareAtCents: data.compareAtCents ?? null,
          },
        });
      } else {
        variant = await tx.productVariant.create({
          data: {
            productId: prod.id,
            sku: data.sku,
            optionsJson: data.optionsJson ?? { condition: data.condition || "New" },
            priceCents: data.priceCents,
            compareAtCents: data.compareAtCents ?? null,
          },
        });
      }

      await tx.inventory.upsert({
        where: { variantId: variant.id },
        update: { available: data.inventoryCount },
        create: { variantId: variant.id, available: data.inventoryCount },
      });

      // Log Audit Event
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "product.submit_review",
          entityType: "Product",
          entityId: prod.id,
          beforeJson: { status: "DRAFT" },
          afterJson: { status: "PENDING_REVIEW" },
        },
      });

      return prod;
    });

    revalidatePath("/");
    revalidatePath("/search");
    revalidatePath("/admin/catalog");
    revalidatePath("/reseller/products");

    await broadcastRealtime("catalog", "catalog.updated", { productId: product.id });
    return { ok: true, productId: product.id, status: product.status };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Toggle product status for retailer:
 * - APPROVED: ON / Live on storefront
 * - UNPUBLISHED: OFF / Inactive (hidden from storefront)
 * - DRAFT: Private (internal draft)
 */
export async function toggleProductVisibility(
  productId: string,
  newStatus: "APPROVED" | "UNPUBLISHED" | "DRAFT"
): Promise<{ ok: true; status: ProductStatus } | { ok: false; error: string }> {
  try {
    const session = await requireRole(["APPROVED_RESELLER", "SUPER_ADMIN", "ADMIN"]);
    const userId = session.user.id;
    const isReseller = session.user.role === "APPROVED_RESELLER";

    const profile = await prisma.resellerProfile.findUnique({
      where: { userId },
    });

    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      return { ok: false, error: "Product not found." };
    }

    if (isReseller && product.resellerProfileId !== profile?.id) {
      return { ok: false, error: "Unauthorized: You do not own this product." };
    }

    const updated = await prisma.product.update({
      where: { id: productId },
      data: { status: newStatus },
    });

    revalidatePath("/");
    revalidatePath("/search");
    revalidatePath("/admin/catalog");
    revalidatePath("/reseller/products");

    await broadcastRealtime("catalog", "catalog.updated", { productId });
    return { ok: true, status: updated.status };
  } catch (err: any) {
    console.error("toggleProductVisibility error:", err);
    return { ok: false, error: err?.message || "Failed to update product status." };
  }
}

