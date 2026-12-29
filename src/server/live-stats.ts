import { prisma } from "@/lib/prisma";

export interface PublicLiveMetrics {
  activeProductsCount: number;
  totalOrdersCount: number;
  approvedSellersCount: number;
  updatedAt: string;
}

/** Public aggregate counts only (zero PII) for storefront & seller live banners. */
export async function getPublicLiveMetrics(): Promise<PublicLiveMetrics> {
  const [activeProductsCount, totalOrdersCount, approvedSellersCount] = await Promise.all([
    prisma.product.count({ where: { status: "APPROVED" } }),
    prisma.order.count({ where: { status: { notIn: ["CANCELLED", "REFUNDED"] } } }),
    prisma.resellerProfile.count({ where: { status: "APPROVED" } }),
  ]);

  return {
    activeProductsCount,
    totalOrdersCount,
    approvedSellersCount,
    updatedAt: new Date().toISOString(),
  };
}
