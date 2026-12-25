import type { ResellerStatus } from "@prisma/client";

/**
 * Shared Prisma filter builder for admin reseller application queries and bulk clearing.
 */
export function buildResellerApplicationWhere(
  statusFilter?: ResellerStatus | "ALL",
  searchQuery?: string
): Record<string, unknown> {
  const whereClause: Record<string, unknown> = {};

  if (statusFilter && statusFilter !== "ALL") {
    whereClause.status = statusFilter;
  }

  if (searchQuery && searchQuery.trim().length > 0) {
    const q = searchQuery.trim();
    whereClause.OR = [
      { resellerProfile: { legalName: { contains: q, mode: "insensitive" } } },
      { resellerProfile: { contactEmail: { contains: q, mode: "insensitive" } } },
      { resellerProfile: { contactPerson: { contains: q, mode: "insensitive" } } },
      { id: { contains: q, mode: "insensitive" } },
    ];
  }

  return whereClause;
}
