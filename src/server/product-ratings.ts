import { prisma } from "@/lib/prisma";

// One indexed aggregation for the displayed products. No review bodies or photos on listings.
export async function withProductRatings<T extends { id: string }>(products: T[]) {
  const ratings = new Map<string, { rating: number; reviewCount: number }>();
  if (products.length) {
    const groups = await prisma.productReview.groupBy({
      by: ["productId"],
      where: { productId: { in: products.map(product => product.id) } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    for (const group of groups) {
      ratings.set(group.productId, { rating: group._avg.rating ?? 0, reviewCount: group._count._all });
    }
  }
  return products.map(product => ({
    ...product, ...(ratings.get(product.id) ?? { rating: 0, reviewCount: 0 }),
  }));
}
