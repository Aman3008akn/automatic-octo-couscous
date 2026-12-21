"use server";

import { randomInt } from "node:crypto";
import type { ChristmasSpin } from "@prisma/client";
import { requireSession, UnauthorizedError } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { onePerBrand, SPIN_PRICE, type SpinResult, type SpinState } from "@/lib/christmas-spin";
import { addToCart, type CartActionResult } from "./cart";

async function productsForSpin() {
  const variants = await prisma.productVariant.findMany({
    where: {
      priceCents: { gt: SPIN_PRICE },
      inventory: { available: { gt: 0 } },
      product: {
        brand: { not: null },
        status: "APPROVED",
        resellerProfile: { status: "APPROVED" },
      },
    },
    orderBy: [{ priceCents: "asc" }, { id: "asc" }],
    select: {
      id: true,
      product: {
        select: {
          brand: true, title: true,
          images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
        },
      },
    },
  });
  return onePerBrand(variants.map(({ id, product }) => ({
    variantId: id,
    brand: product.brand ?? "",
    title: product.title,
    imageUrl: product.images[0]?.url ?? null,
  })));
}

function readResult(spin: ChristmasSpin): SpinResult {
  if (spin.orderId) return { kind: "redeemed" };
  const { variantId, brand, title, imageUrl } = spin;
  if (!variantId || !title || !brand) return { kind: "miss" };
  return { kind: "offer", product: { variantId, brand, title, imageUrl } };
}

export async function getSpinState(): Promise<SpinState> {
  let userId: string | undefined;
  try {
    userId = (await requireSession()).user.id;
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error;
  }

  if (userId) {
    const saved = await prisma.christmasSpin.findUnique({ where: { userId } });
    if (saved) return { signedIn: true, products: [], result: readResult(saved) };
  }
  return { signedIn: !!userId, products: await productsForSpin(), result: null };
}

export async function spinOnce(displayedIds: string[]): Promise<SpinState> {
  const { user } = await requireSession();
  const userId = user.id;
  const saved = await prisma.christmasSpin.findUnique({ where: { userId } });
  if (saved) return { signedIn: true, products: [], result: readResult(saved) };

  // Never draw from a client-supplied list. Let the shopper see any stock changes first.
  const products = await productsForSpin();
  if (!products.length || products.length !== displayedIds.length ||
      products.some((item, i) => item.variantId !== displayedIds[i])) {
    return { signedIn: true, products, result: null };
  }

  // Equally sized segments, with exactly one extra slot for no offer.
  const product = products[randomInt(products.length + 1)];
  try {
    const spin = await prisma.christmasSpin.create({
      data: {
        userId,
        variantId: product?.variantId ?? null,
        brand: product?.brand ?? null,
        title: product?.title ?? null,
        imageUrl: product?.imageUrl ?? null,
        orderId: null,
      },
    });
    return { signedIn: true, products, result: readResult(spin) };
  } catch (error) {
    // A second tab or a retried request must receive the same saved result.
    const prior = await prisma.christmasSpin.findUnique({ where: { userId } });
    if (!prior) throw error;
    return { signedIn: true, products: [], result: readResult(prior) };
  }
}

export async function addSpinProduct(): Promise<CartActionResult> {
  const { user } = await requireSession();
  const spin = await prisma.christmasSpin.findUnique({ where: { userId: user.id } });
  if (!spin?.variantId || spin.orderId) {
    return { ok: false, error: "There is no unused offer on this account." };
  }
  return addToCart(spin.variantId, 1, true);
}
