import { prisma } from "@/lib/prisma";

/**
 * Enrich order items with product slug, primary image URL, and seller name in one batched query.
 */
export async function enrichOrderItems<T extends { variantId: string }>(items: T[]) {
  const variantIds = Array.from(
    new Set(items.map((item) => item.variantId).filter((id) => /^[0-9a-fA-F]{24}$/.test(id)))
  );

  if (variantIds.length === 0) {
    return items.map((item) => ({
      ...item,
      productSlug: null as string | null,
      imageUrl: null as string | null,
      sellerName: "Verified Reseller",
    }));
  }

  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: {
      id: true,
      product: {
        select: {
          slug: true,
          images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
          resellerProfile: { select: { storeName: true, legalName: true } },
        },
      },
    },
  });

  const variantMap = new Map(variants.map((v) => [v.id, v]));

  return items.map((item) => {
    const variant = variantMap.get(item.variantId);
    return {
      ...item,
      productSlug: variant?.product?.slug ?? null,
      imageUrl: variant?.product?.images?.[0]?.url ?? null,
      sellerName:
        variant?.product?.resellerProfile?.storeName?.trim() ||
        variant?.product?.resellerProfile?.legalName?.trim() ||
        "Cartygo Official",
    };
  });
}
