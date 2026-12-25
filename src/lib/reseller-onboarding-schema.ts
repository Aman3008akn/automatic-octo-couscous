import { z } from "zod";
import { storefrontCategories } from "./storefront-categories";

export const INDIAN_PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const INDIAN_GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const INDIAN_IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export const SELLER_BUSINESS_TYPES = [
  "Sole Proprietorship / Individual",
  "Partnership / LLP",
  "Private Limited (Pvt. Ltd.)",
  "One Person Company (OPC)",
  "Public Limited / HUF",
  "LLC",
  "Corporation",
  "Partnership",
  "Sole Proprietorship",
] as const;

export const SELLER_CATEGORY_OPTIONS = Array.from(
  new Set([
    ...storefrontCategories.map(([label]) => label),
    "Automotive & Tools",
    "Books & Stationery",
  ])
);

export const POPULAR_INDIAN_BANKS = [
  "State Bank of India (SBI)",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Punjab National Bank (PNB)",
  "Bank of Baroda",
  "Canara Bank",
  "IndusInd Bank",
  "Union Bank of India",
  "IDFC FIRST Bank",
  "Other Bank",
] as const;

export const DEFAULT_SELLER_SLA_NOTE =
  "Committed to Pre-Delivery Quality Check, 7-day customer delivery SLA, 1-hour cancellation policy, and 72-hour post-delivery replacement & return support.";

export const resellerDocumentInputSchema = z.object({
  kind: z.enum(["pan_card", "gst_certificate", "cancelled_cheque", "brand_auth"]),
  storageKey: z.string().min(1),
});

export const resellerApplicationSchema = z
  .object({
    storeName: z
      .string()
      .trim()
      .min(2, "Seller display / store name is required."),
    legalName: z.string().trim().min(2, "Legal business name is required."),
    contactPerson: z
      .string()
      .trim()
      .min(2, "Authorised contact person name is required."),
    contactEmail: z.string().trim().email("Valid business email is required."),
    contactPhone: z
      .string()
      .trim()
      .min(10, "Valid 10-digit mobile number is required."),
    country: z.string().trim().min(2, "Country is required."),
    businessType: z.string().trim().min(2, "Business entity type is required."),
    gstRegistered: z.boolean().default(false),
    gstin: z.string().trim().toUpperCase().optional(),
    panNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(INDIAN_PAN_REGEX, "Enter a valid 10-character PAN (e.g. ABCDE1234F)."),
    pickupAddressLine1: z
      .string()
      .trim()
      .min(5, "Pickup / warehouse street address is required."),
    pickupCity: z.string().trim().min(2, "Pickup city is required."),
    pickupState: z.string().trim().min(2, "Pickup state is required."),
    pickupPincode: z
      .string()
      .trim()
      .regex(PINCODE_REGEX, "Enter a valid 6-digit pickup pincode."),
    bankAccountHolder: z
      .string()
      .trim()
      .min(2, "Bank account holder name is required."),
    bankName: z.string().trim().min(2, "Bank name is required."),
    bankAccountNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{8,20}$/, "Enter a valid bank account number (8–20 digits)."),
    bankIfscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(INDIAN_IFSC_REGEX, "Enter a valid 11-character IFSC (e.g. SBIN0001234)."),
    upiId: z.string().trim().max(100).optional(),
    fulfillmentMode: z.enum(["reseller", "cartygo", "cartigo"]),
    categories: z.array(z.string()).min(1, "Select at least one category."),
    monthlyVolumeEst: z.number().int().positive().optional(),
    returnPolicyNote: z.string().max(1000).optional(),
    businessDescription: z.string().max(2000).optional(),
    documents: z.array(resellerDocumentInputSchema).max(6).optional(),
    agreedToTerms: z
      .boolean()
      .refine((val) => val === true, "You must agree to Cartygo Seller terms."),
  })
  .superRefine((val, ctx) => {
    if (val.gstRegistered) {
      if (!val.gstin || !INDIAN_GSTIN_REGEX.test(val.gstin)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["gstin"],
          message: "Enter a valid 15-character GSTIN (e.g. 07ABCDE1234F1Z5).",
        });
      }
    }
  });

export type ResellerApplicationInput = z.infer<typeof resellerApplicationSchema>;
