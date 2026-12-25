import { describe, expect, it } from "vitest";
import { accountNavigation } from "../src/lib/account-navigation";

describe("account navigation", () => {
  it.each(["ADMIN", "SUPER_ADMIN"] as const)("shows both destinations to %s without a seller profile", role => {
    expect(accountNavigation(role)).toMatchObject({
      executive: true,
      showAdminConsole: true,
      showSellerDashboard: true,
      sellerHref: "/reseller/dashboard",
      sellerLabel: "Seller Dashboard",
    });
  });

  it.each(["MODERATOR", "SUPPORT", "FINANCE"] as const)("preserves console access for %s", role => {
    expect(accountNavigation(role)).toMatchObject({
      executive: false, showAdminConsole: true, showSellerDashboard: false,
    });
  });

  it("keeps approved sellers separate from administrators", () => {
    for (const links of [accountNavigation("APPROVED_RESELLER"), accountNavigation("CUSTOMER", true)]) {
      expect(links.showAdminConsole).toBe(false);
      expect(links.sellerHref).toBe("/reseller/dashboard");
    }
  });

  it("takes applicants to their application, without management links", () => {
    expect(accountNavigation("RESELLER_APPLICANT")).toMatchObject({
      sellerHref: "/reseller/status", showAdminConsole: false, showSellerDashboard: false,
    });
  });

  it.each(["CUSTOMER", undefined] as const)("keeps management links out of a %s menu", role => {
    expect(accountNavigation(role)).toMatchObject({
      showAdminConsole: false, showSellerDashboard: false, sellerHref: "/reseller",
    });
  });
});
