"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession, UnauthorizedError } from "@/lib/authz";
import { broadcastRealtime } from "./realtime";
import { prepareReviewPhotos, saveWithReviewPhotos } from "./review-photos";

export interface ReviewItem {
  id: string;
  userName: string;
  rating: number;
  title: string | null;
  comment: string;
  photoUrls: string[];
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface ReviewStats {
  averageRating: number;
  totalReviews: number;
  ratingDistribution: Record<number, number>;
  reviews: ReviewItem[];
}

const publicFields = {
  id: true, userName: true, rating: true, title: true, comment: true,
  photoUrls: true, verifiedPurchase: true, createdAt: true,
} as const;

function publicReview(row: Omit<ReviewItem, "createdAt"> & { createdAt: Date }): ReviewItem {
  return { ...row, photoUrls: row.photoUrls ?? [], createdAt: row.createdAt.toISOString() };
}

export async function getProductReviews(productId: string): Promise<ReviewStats> {
  const [rows, counts] = await Promise.all([
    prisma.productReview.findMany({
      where: { productId }, select: publicFields, orderBy: { createdAt: "desc" }, take: 50,
    }),
    prisma.productReview.groupBy({ by: ["rating"], where: { productId }, _count: { _all: true } }),
  ]);
  let totalReviews = 0, sum = 0;
  const ratingDistribution: Record<number, number> = {};
  for (const { rating, _count } of counts) {
    ratingDistribution[rating] = _count._all;
    totalReviews += _count._all;
    sum += rating * _count._all;
  }
  return {
    averageRating: totalReviews ? Number((sum / totalReviews).toFixed(1)) : 0,
    totalReviews, ratingDistribution, reviews: rows.map(publicReview),
  };
}

const reviewInput = z.object({
  productId: z.string().regex(/^[a-f0-9]{24}$/i),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  comment: z.string().trim().min(5).max(3000),
  userName: z.string().trim().max(80).optional(),
});

export async function submitProductReview(data: z.input<typeof reviewInput>, photos: FormData) {
  const parsed = reviewInput.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Check your rating, name and review text." } as const;
  const { productId, rating, title, comment, userName } = parsed.data;
  try {
    const files = photos.getAll("photos");
    const session = await requireSession().catch(error => {
      if (error instanceof UnauthorizedError) return null;
      throw error;
    });
    if (files.length && !session) {
      return { ok: false, error: "Please sign in to attach photos." } as const;
    }
    const product = await prisma.product.findUnique({
      where: { id: productId }, select: { slug: true, status: true, variants: { select: { id: true } } },
    });
    if (product?.status !== "APPROVED") return { ok: false, error: "Product is unavailable." } as const;

    const images = await prepareReviewPhotos(files).catch(() => null);
    if (!images) return { ok: false, error: "Could not read those photos. Choose up to 3 valid photos." } as const;
    const purchase = session && await prisma.orderItem.findFirst({
      where: {
        order: { userId: session.user.id, status: "DELIVERED" },
        variantId: { in: product.variants.map(v => v.id) },
      },
      select: { id: true },
    });
    const review = await saveWithReviewPhotos(productId, images, photoUrls =>
      prisma.productReview.create({
        data: {
          productId, userId: session?.user.id, userEmail: session?.user.email,
          userName: userName || session?.user.name || "Customer",
          rating, title: title || null, comment, photoUrls, verifiedPurchase: !!purchase,
        },
        select: publicFields,
      })
    );
    revalidatePath(`/products/${product.slug}`);
    revalidatePath("/");
    revalidatePath("/search");
    await broadcastRealtime("catalog", "reviews.updated", { productId, slug: product.slug });
    return { ok: true, review: publicReview(review) } as const;
  } catch (error) {
    console.error("Review could not be saved", error instanceof Error ? error.name : "Unknown error");
    return { ok: false, error: "Could not save your review. Please try again." } as const;
  }
}
