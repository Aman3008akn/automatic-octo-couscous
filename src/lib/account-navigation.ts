import type { Role } from "@prisma/client";

// Menu visibility only. Protected pages and actions check the session on the server.
export const CONSOLE_ROLES: Role[] = ["MODERATOR", "SUPPORT", "FINANCE", "ADMIN", "SUPER_ADMIN"];

export function accountNavigation(role?: Role, approvedProfile = false) {
  const executive = role === "ADMIN" || role === "SUPER_ADMIN";
  const showSellerDashboard = executive || role === "APPROVED_RESELLER" || approvedProfile;
  const showAdminConsole = !!role && CONSOLE_ROLES.includes(role);

  const sellerHref = showSellerDashboard
    ? "/reseller/dashboard"
    : role === "RESELLER_APPLICANT" ? "/reseller/status" : "/reseller";
  const sellerLabel = showSellerDashboard
    ? "Seller Dashboard"
    : role === "RESELLER_APPLICANT" ? "Application Status" : "Sell on Cartygo";

  return { executive, showSellerDashboard, showAdminConsole, sellerHref, sellerLabel };
}
