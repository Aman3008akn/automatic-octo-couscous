"use server";

import { unstable_cache } from "next/cache";
import { withProductRatings } from "./product-ratings";
import { prisma } from "@/lib/prisma";

export type SearchParams = {
  q?: string;
  categorySlug?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  sortBy?: "relevance" | "price_asc" | "price_desc" | "newest";
  take?: number;
  skip?: number;
  includeCount?: boolean;
};

/**
 * Perform server-side search across published marketplace products.
 * Includes graceful error handling for production database connections.
 */
export async function searchCatalog(params: SearchParams = {}) {
  try {
    const {
      q,
      categorySlug,
      minPriceCents,
      maxPriceCents,
      sortBy = "newest",
      take = 24,
      skip = 0,
      includeCount = true,
    } = params;

    const andConditions: any[] = [
      { status: "APPROVED" },
      {
        OR: [
          { resellerProfile: { status: "APPROVED" } },
          { resellerProfile: { user: { role: { in: ["SUPER_ADMIN", "ADMIN"] } } } },
        ],
      },
    ];

    if (categorySlug && categorySlug !== "all") {
      andConditions.push({ category: { slug: categorySlug } });
    }

    if (q && q.trim().length > 0) {
      const queryStr = q.trim();
      andConditions.push({
        OR: [
          { title: { contains: queryStr, mode: "insensitive" } },
          { description: { contains: queryStr, mode: "insensitive" } },
          { brand: { contains: queryStr, mode: "insensitive" } },
          { category: { name: { contains: queryStr, mode: "insensitive" } } },
        ],
      });
    }

    if (minPriceCents !== undefined || maxPriceCents !== undefined) {
      andConditions.push({
        variants: {
          some: {
            priceCents: {
              gte: minPriceCents ?? 0,
              lte: maxPriceCents ?? 99999999,
            },
          },
        },
      });
    }

    const whereClause: Record<string, unknown> = {
      AND: andConditions,
    };

    const isPriceSort = sortBy === "price_asc" || sortBy === "price_desc";
    const queryTake = isPriceSort ? Math.min(Math.max(take * 4, 24), 60) : take;

    const [products, totalCount] = await Promise.all([
      prisma.product.findMany({
        where: whereClause,
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          brand: true,
          condition: true,
          category: { select: { name: true, slug: true } },
          images: {
            take: 2,
            orderBy: { sortOrder: "asc" },
            select: { url: true },
          },
          variants: {
            take: 1,
            select: {
              id: true,
              priceCents: true,
              compareAtCents: true,
              inventory: { select: { available: true } },
            },
          },
          resellerProfile: {
            select: {
              storeName: true,
              legalName: true,
              user: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: queryTake,
        skip: isPriceSort ? 0 : skip,
      }),
      includeCount ? prisma.product.count({ where: whereClause }) : Promise.resolve(0),
    ]);

    let items = products.map((p) => {
      const variant = p.variants[0];
      const priceCents = variant?.priceCents ?? 0;
      const compareAtCents = variant?.compareAtCents ?? 0;
      const discountPercent =
        compareAtCents > priceCents ? Math.round(((compareAtCents - priceCents) / compareAtCents) * 100) : 0;

      const sellerName =
        p.resellerProfile?.storeName?.trim() ||
        p.resellerProfile?.legalName?.trim() ||
        p.resellerProfile?.user?.name?.trim() ||
        "Cartygo Official";

      return {
        id: p.id,
        slug: p.slug,
        defaultVariantId: variant?.id,
        title: p.title,
        description: p.description,
        brand: p.brand,
        condition: p.condition,
        categoryName: p.category.name,
        categorySlug: p.category.slug,
        imageUrl: p.images[0]?.url || "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop",
        hoverImageUrl: p.images[1]?.url || p.images[0]?.url || "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop",
        priceCents,
        compareAtCents,
        discountPercent,
        sellerName,
        availableStock: variant?.inventory?.available ?? 0,
      };
    });

    if (sortBy === "price_asc") {
      items.sort((a, b) => a.priceCents - b.priceCents);
    } else if (sortBy === "price_desc") {
      items.sort((a, b) => b.priceCents - a.priceCents);
    }

    if (isPriceSort) {
      items = items.slice(skip, skip + take);
    }

    return {
      items: await withProductRatings(items),
      totalCount,
    };
  } catch (error) {
    console.error("Database connection error in searchCatalog:", error);
    return {
      items: [],
      totalCount: 0,
    };
  }
}

/**
 * Autocomplete search suggestions for header input with fallback error handling.
 */
export async function getSearchSuggestions(query: string) {
  if (!query || query.trim().length < 2) return [];

  try {
    const q = query.trim();
    const products = await prisma.product.findMany({
      where: {
        status: "APPROVED",
        OR: [
          { resellerProfile: { status: "APPROVED" } },
          { resellerProfile: { user: { role: { in: ["SUPER_ADMIN", "ADMIN"] } } } },
        ],
        AND: [
          {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { brand: { contains: q, mode: "insensitive" } },
            ],
          },
        ],
      },
      select: { title: true, slug: true, category: { select: { name: true } } },
      take: 6,
    });

    return products.map((p) => ({
      title: p.title,
      slug: p.slug,
      categoryName: p.category.name,
    }));
  } catch (error) {
    console.error("Database connection error in getSearchSuggestions:", error);
    return [];
  }
}

const getCachedStorefrontCategories = unstable_cache(
  async () => {
    const categories = await prisma.category.findMany({
      include: {
        _count: {
          select: {
            products: {
              where: {
                status: "APPROVED",
                OR: [
                  { resellerProfile: { status: "APPROVED" } },
                  { resellerProfile: { user: { role: { in: ["SUPER_ADMIN", "ADMIN"] } } } },
                ],
              },
            },
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      productCount: c._count.products,
    }));
  },
  ["storefront-categories"],
  { revalidate: 60, tags: ["catalog"] }
);

/**
 * Get active marketplace categories with fallback error handling.
 */
export async function getStorefrontCategories() {
  try {
    return await getCachedStorefrontCategories();
  } catch (error) {
    console.error("Database connection error in getStorefrontCategories:", error);
    return [];
  }
}
