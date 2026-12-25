import { describe, expect, it } from "vitest";
import {
  DEFAULT_SELLER_SLA_NOTE,
  resellerApplicationSchema,
} from "../src/lib/reseller-onboarding-schema";

describe("reseller onboarding schema", () => {
  const validPayload = {
    storeName: "Royal Electronics Hub",
    legalName: "Royal Electronics Pvt. Ltd.",
    contactPerson: "Rohit Verma",
    contactEmail: "rohit@royalelectronics.in",
    contactPhone: "+91 9876543210",
    country: "IN",
    businessType: "Private Limited (Pvt. Ltd.)",
    gstRegistered: true,
    gstin: "07ABCDE1234F1Z5",
    panNumber: "ABCDE1234F",
    pickupAddressLine1: "Shop 14, Ground Floor, Nehru Place",
    pickupCity: "New Delhi",
    pickupState: "Delhi",
    pickupPincode: "110019",
    bankAccountHolder: "Royal Electronics Pvt. Ltd.",
    bankName: "HDFC Bank",
    bankAccountNumber: "50200012345678",
    bankIfscCode: "HDFC0001234",
    upiId: "royal@okhdfcbank",
    fulfillmentMode: "reseller" as const,
    categories: ["Electronics", "Mobiles & Tablets"],
    monthlyVolumeEst: 150,
    returnPolicyNote: DEFAULT_SELLER_SLA_NOTE,
    businessDescription: "Authorized multi-brand electronics distributor.",
    agreedToTerms: true,
  };

  it("accepts a complete Indian Amazon/Flipkart-style seller application", () => {
    const parsed = resellerApplicationSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
  });

  it("requires valid 15-character GSTIN when gstRegistered is true", () => {
    const badGstin = resellerApplicationSchema.safeParse({
      ...validPayload,
      gstRegistered: true,
      gstin: "INVALID-GST",
    });
    expect(badGstin.success).toBe(false);
  });

  it("allows non-GST exempted sellers without a GSTIN while still requiring valid PAN", () => {
    const exempt = resellerApplicationSchema.safeParse({
      ...validPayload,
      gstRegistered: false,
      gstin: undefined,
    });
    expect(exempt.success).toBe(true);

    const badPan = resellerApplicationSchema.safeParse({
      ...validPayload,
      gstRegistered: false,
      panNumber: "12345",
    });
    expect(badPan.success).toBe(false);
  });

  it("validates 6-digit Indian pincode and 11-character IFSC code", () => {
    expect(
      resellerApplicationSchema.safeParse({
        ...validPayload,
        pickupPincode: "012345",
      }).success
    ).toBe(false);

    expect(
      resellerApplicationSchema.safeParse({
        ...validPayload,
        bankIfscCode: "BADIFSC",
      }).success
    ).toBe(false);
  });
});
