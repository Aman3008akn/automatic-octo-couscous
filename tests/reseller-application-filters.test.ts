import { describe, expect, it } from "vitest";
import { buildResellerApplicationWhere } from "../src/lib/reseller-application-filters";

describe("buildResellerApplicationWhere", () => {
  it("returns an empty clause when status is ALL and search is blank", () => {
    expect(buildResellerApplicationWhere("ALL", "   ")).toEqual({});
    expect(buildResellerApplicationWhere(undefined, undefined)).toEqual({});
  });

  it("filters by exact ResellerStatus when statusFilter is set", () => {
    expect(buildResellerApplicationWhere("PENDING_REVIEW")).toEqual({
      status: "PENDING_REVIEW",
    });
    expect(buildResellerApplicationWhere("DRAFT", "")).toEqual({
      status: "DRAFT",
    });
  });

  it("adds case-insensitive OR search across legalName, contactEmail, contactPerson, and id", () => {
    expect(buildResellerApplicationWhere("REJECTED", "  aman  ")).toEqual({
      status: "REJECTED",
      OR: [
        { resellerProfile: { legalName: { contains: "aman", mode: "insensitive" } } },
        { resellerProfile: { contactEmail: { contains: "aman", mode: "insensitive" } } },
        { resellerProfile: { contactPerson: { contains: "aman", mode: "insensitive" } } },
        { id: { contains: "aman", mode: "insensitive" } },
      ],
    });
  });
});
