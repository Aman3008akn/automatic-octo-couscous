"use server";

import { prisma } from "@/lib/prisma";
import { withDelivery, quoteDelivery } from "./shipping";
import { requireSession } from "@/lib/authz";
import { priceCart, priceCartLine } from "@/lib/christmas-spin";

export type CartActionResult =
  | { ok: true; cartCount?: number }
  | { ok: false; error: string };

async function getCartItemCount(cartId: string): Promise<number> {
  const agg = await prisma.cartItem.aggregate({
    where: { cartId },
    _sum: { quantity: true },
  });
  return agg._sum.quantity ?? 0;
}

/**
 * Lightweight header summary (cart item count + reseller status) in a single server call.
 */
export async function getHeaderSummary() {
  const session = await requireSession();
  const userId = session.user.id;
  const role = session.user.role;

  const [cart, resellerProfile] = await Promise.all([
    prisma.cart.findUnique({
      where: { userId },
      select: {
        items: {
          select: { quantity: true },
        },
      },
    }),
    role === "APPROVED_RESELLER"
      ? Promise.resolve({ status: "APPROVED" })
      : prisma.resellerProfile.findUnique({
          where: { userId },
          select: { status: true },
        }),
  ]);

  const cartCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const isResellerVerified = role === "APPROVED_RESELLER" || resellerProfile?.status === "APPROVED";

  return { cartCount, isResellerVerified };
}

/**
 * Get current signed-in user's cart with items and total calculation.
 */
export async function getCart(postalCode = "") {
  const session = await requireSession();
  const userId = (session.user as { id: string }).id;

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        include: {
          cart: false,
        },
      },
    },
  });

  if (!cart || cart.items.length === 0) {
    return {
      id: cart?.id ?? null,
      items: [],
      subtotalCents: 0,
      delivery: quoteDelivery([], postalCode, true),
      shippingCents: 0,
      taxCents: 0,
      taxLabel: "Estimated GST (18%)",
      totalCents: 0,
      spinVariantId: null,
    };
  }

  // Fetch variant details for all cart items
  const variantIds = cart.items.map((i) => i.variantId);
  const [spin, variants] = await Promise.all([
    prisma.christmasSpin.findUnique({ where: { userId }, select: { variantId: true, orderId: true } }),
    prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: {
        product: {
          include: {
            images: { take: 1, orderBy: { sortOrder: "asc" } },
            resellerProfile: { select: { storeName: true, legalName: true, id: true, fulfillmentMode: true, status: true, pickupPincode: true } },
          },
        },
        inventory: true,
      },
    }),
  ]);

  const variantMap = new Map(variants.map((v) => [v.id, v]));

  const pickupPins = new Set<string | null>();
  let subtotalCents = 0;

  const detailedItems = cart.items.map((item) => {
    const v = variantMap.get(item.variantId);
    // Check product and reseller approval status
    const isSellable = v?.product.status === "APPROVED" && v?.product.resellerProfile?.status === "APPROVED";
    const line = priceCartLine(
      v?.priceCents ?? 0,
      item.quantity,
      isSellable && spin?.variantId === item.variantId && !spin.orderId
    );
    if (isSellable) {
      subtotalCents += line.lineTotalCents;
      pickupPins.add(v.product.resellerProfile.pickupPincode);
    }

    const isCartygoFulfill = v?.product.resellerProfile.fulfillmentMode === "cartygo" || v?.product.resellerProfile.fulfillmentMode === "cartigo";
    const deliveryDays = isCartygoFulfill ? 2 : 4;
    const deliveryDate = new Date(Date.now() + deliveryDays * 24 * 60 * 60 * 1000);
    const deliveryEstimate = `${isCartygoFulfill ? "Express Delivery" : "Standard Delivery"} by ${deliveryDate.toLocaleDateString("en-IN", { month: "short", day: "numeric", weekday: "short" })}`;

    return {
      id: item.id,
      variantId: item.variantId,
      productId: v?.product.id ?? "",
      quantity: item.quantity,
      ...line,
      slug: v?.product.slug,
      sku: v?.sku ?? "N/A",
      title: v?.product.title ?? "Product",
      brand: v?.product.brand ?? "",
      imageUrl: v?.product.images[0]?.url ?? null,
      resellerName: v?.product.resellerProfile.storeName?.trim() || v?.product.resellerProfile.legalName || "Cartygo Official",
      resellerProfileId: v?.product.resellerProfile.id ?? "",
      availableStock: v?.inventory?.available ?? 0,
      compareAtCents: v?.compareAtCents ?? line.regularPriceCents,
      deliveryEstimate,
      isAvailable: isSellable,
    };
  });

  const spinVariantId = detailedItems.find((item) => item.spinOffer)?.variantId ?? null;
  return {
    id: cart.id,
    items: detailedItems,
    spinVariantId,
    ...withDelivery(priceCart(subtotalCents, !!spinVariantId), pickupPins, postalCode),
    taxLabel: spinVariantId ? "Additional tax on regular items" : "Estimated GST (18%)",
  };
}

/**
 * Add product variant to cart.
 */
export async function addToCart(variantIdOrSlug: string, quantity = 1, onlyIfMissing = false): Promise<CartActionResult> {
  const session = await requireSession();
  const userId = (session.user as { id: string }).id;
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return { ok: false, error: "Choose a valid quantity." };
  }

  let variant: {
    id: string;
    inventory: { available: number } | null;
    product: { status: string; resellerProfile: { status: string } | null };
  } | null = null;

  // Only query by ID if it's a valid 24-character hex string (MongoDB ObjectId)
  if (/^[0-9a-fA-F]{24}$/.test(variantIdOrSlug)) {
    variant = await prisma.productVariant.findUnique({
      where: { id: variantIdOrSlug },
      select: {
        id: true,
        inventory: { select: { available: true } },
        product: {
          select: {
            status: true,
            resellerProfile: { select: { status: true } },
          },
        },
      },
    });
  }

  if (!variant) {
    const product = await prisma.product.findUnique({
      where: { slug: variantIdOrSlug },
      select: {
        status: true,
        resellerProfile: { select: { status: true } },
        variants: {
          take: 1,
          select: {
            id: true,
            inventory: { select: { available: true } },
          },
        },
      },
    });
    const firstVariant = product?.variants[0];
    if (product && firstVariant) {
      variant = {
        id: firstVariant.id,
        inventory: firstVariant.inventory,
        product: {
          status: product.status,
          resellerProfile: product.resellerProfile,
        },
      };
    }
  }

  if (!variant) {
    return { ok: false, error: "Product variant not found." };
  }

  // Marketplace integrity check: Product and Reseller must both be APPROVED
  if (variant.product.status !== "APPROVED" || variant.product.resellerProfile?.status !== "APPROVED") {
    return { ok: false, error: "This product is currently unavailable from verified sellers." };
  }

  const available = variant.inventory?.available ?? 0;
  if (available < quantity) {
    return { ok: false, error: `Only ${available} units available in stock.` };
  }

  try {
    const cart = await prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
      select: {
        id: true,
        items: {
          select: { id: true, variantId: true, quantity: true },
        },
      },
    });

    const existingItem = cart.items.find((it) => it.variantId === variant!.id);
    const currentTotalCount = cart.items.reduce((sum, it) => sum + it.quantity, 0);

    if (existingItem) {
      if (onlyIfMissing) return { ok: true, cartCount: currentTotalCount };
      const newQty = existingItem.quantity + quantity;
      if (newQty > available) {
        return { ok: false, error: `Cannot add more than available stock (${available} units).` };
      }
      await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: newQty },
      });
    } else {
      await prisma.cartItem.create({
        data: {
          cartId: cart.id,
          variantId: variant.id,
          quantity,
        },
      });
    }

    return { ok: true, cartCount: currentTotalCount + quantity };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * Update cart item quantity with strict user ownership and inventory stock validation.
 */
export async function updateCartItemQuantity(cartItemId: string, quantity: number): Promise<CartActionResult> {
  try {
    const session = await requireSession();
    const userId = (session.user as { id: string }).id;

    if (!Number.isSafeInteger(quantity)) return { ok: false, error: "Choose a valid quantity." };
    if (quantity <= 0) {
      return removeFromCart(cartItemId);
    }

    // Ownership check: Ensure cart belongs to the signed-in user
    const item = await prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });

    if (!item || item.cart.userId !== userId) {
      return { ok: false, error: "Cart item not found or unauthorized." };
    }

    // Stock availability validation
    const variant = await prisma.productVariant.findUnique({
      where: { id: item.variantId },
      include: { inventory: true },
    });

    const available = variant?.inventory?.available ?? 0;
    if (quantity > available) {
      return { ok: false, error: `Only ${available} units available in stock.` };
    }

    await prisma.cartItem.update({
      where: { id: cartItemId },
      data: { quantity },
    });

    const cartCount = await getCartItemCount(item.cartId);
    return { ok: true, cartCount };
  } catch (error: any) {
    console.error("Error updating cart quantity:", error);
    return { ok: false, error: error?.message || "Failed to update quantity." };
  }
}

/**
 * Remove line item from cart with user ownership validation.
 */
export async function removeFromCart(cartItemId: string): Promise<CartActionResult> {
  try {
    const session = await requireSession();
    const userId = (session.user as { id: string }).id;

    // Ownership check
    const item = await prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });

    if (!item || item.cart.userId !== userId) {
      return { ok: false, error: "Cart item not found or unauthorized." };
    }

    await prisma.cartItem.delete({
      where: { id: cartItemId },
    });

    const cartCount = await getCartItemCount(item.cartId);
    return { ok: true, cartCount };
  } catch (error: any) {
    console.error("Error removing cart item:", error);
    return { ok: false, error: error?.message || "Failed to remove item." };
  }
}

/**
 * Move item from cart to wishlist (Save for later) with ownership verification.
 */
export async function saveForLater(cartItemId: string): Promise<CartActionResult> {
  try {
    const session = await requireSession();
    const userId = (session.user as { id: string }).id;

    // Ownership check & get product reference
    const item = await prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });

    if (!item || item.cart.userId !== userId) {
      return { ok: false, error: "Cart item not found or unauthorized." };
    }

    const variant = await prisma.productVariant.findUnique({
      where: { id: item.variantId },
      select: { productId: true },
    });

    const productId = variant?.productId;

    await prisma.$transaction(async (tx) => {
      // 1. Upsert wishlist
      const wishlist = await tx.wishlist.upsert({
        where: { userId },
        update: {},
        create: { userId },
      });

      // 2. Add to wishlist if not already there
      if (productId) {
        const exists = await tx.wishlistItem.findUnique({
          where: {
            wishlistId_productId: { wishlistId: wishlist.id, productId },
          },
        });
        if (!exists) {
          await tx.wishlistItem.create({
            data: {
              wishlistId: wishlist.id,
              productId,
            },
          });
        }
      }

      // 3. Remove from cart
      await tx.cartItem.delete({
        where: { id: cartItemId },
      });
    });

    const cartCount = await getCartItemCount(item.cartId);
    return { ok: true, cartCount };
  } catch (error: any) {
    console.error("Error saving for later:", error);
    return { ok: false, error: error?.message || "Failed to save item for later." };
  }
}
