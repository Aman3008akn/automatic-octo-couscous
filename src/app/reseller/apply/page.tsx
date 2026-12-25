"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Headphones,
  Loader2,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Store,
  Upload,
} from "lucide-react";
import { useSession } from "@/lib/supabase/hooks";
import {
  getMyResellerStatus,
  saveResellerApplicationDraft,
  submitResellerApplication,
} from "@/server/reseller-onboarding";
import { resolveCityAndStateFromPostOffices } from "@/lib/pincode";
import {
  DEFAULT_SELLER_SLA_NOTE,
  INDIAN_GSTIN_REGEX,
  INDIAN_IFSC_REGEX,
  INDIAN_PAN_REGEX,
  PINCODE_REGEX,
  POPULAR_INDIAN_BANKS,
  SELLER_BUSINESS_TYPES,
  SELLER_CATEGORY_OPTIONS,
} from "@/lib/reseller-onboarding-schema";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type StepNum = 1 | 2 | 3 | 4 | 5;
type DocKind = "pan_card" | "gst_certificate" | "cancelled_cheque" | "brand_auth";

type UploadedDoc = {
  kind: DocKind;
  storageKey: string;
};

const STEPS: ReadonlyArray<{ num: StepNum; label: string; short: string }> = [
  { num: 1, label: "Business & Tax KYC", short: "Tax & KYC" },
  { num: 2, label: "Pickup Address", short: "Pickup" },
  { num: 3, label: "Catalog & SLA", short: "Catalog" },
  { num: 4, label: "Bank & Documents", short: "Payouts" },
  { num: 5, label: "Review & Launch", short: "Submit" },
];

const DOC_SLOTS: ReadonlyArray<{ kind: DocKind; label: string; hint: string }> = [
  { kind: "pan_card", label: "PAN Card Copy", hint: "Clear photo/scan of Business or Proprietor PAN (PNG/JPG)" },
  { kind: "cancelled_cheque", label: "Cancelled Cheque / Passbook", hint: "Shows Account Number & IFSC for payouts" },
  { kind: "gst_certificate", label: "GST Certificate (Optional)", hint: "Required if GST registered" },
  { kind: "brand_auth", label: "Brand Authorization / Invoice (Optional)", hint: "Optional brand authorization for branded electronics/beauty" },
];

export default function ResellerApplicationPage() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();

  const [step, setStep] = useState<StepNum>(1);

  // Step 1: Business & Tax KYC
  const [storeName, setStoreName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [businessType, setBusinessType] = useState<string>(SELLER_BUSINESS_TYPES[0]);
  const [contactPerson, setContactPerson] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [gstRegistered, setGstRegistered] = useState(true);
  const [gstin, setGstin] = useState("");

  // Step 2: Pickup Address & Dispatch
  const [pickupPincode, setPickupPincode] = useState("");
  const [pickupAddressLine1, setPickupAddressLine1] = useState("");
  const [pickupArea, setPickupArea] = useState("");
  const [availableAreas, setAvailableAreas] = useState<string[]>([]);
  const [pickupCity, setPickupCity] = useState("");
  const [pickupState, setPickupState] = useState("");
  const [country, setCountry] = useState("IN");
  const [fulfillmentMode, setFulfillmentMode] = useState<"reseller" | "cartygo">("reseller");
  const [loadingPincode, setLoadingPincode] = useState(false);
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const pincodeSeqRef = useRef(0);

  // Step 3: Catalog & SLA
  const [categories, setCategories] = useState<string[]>(["Electronics"]);
  const [monthlyVolumeEst, setMonthlyVolumeEst] = useState<number>(100);
  const [returnPolicyNote, setReturnPolicyNote] = useState(DEFAULT_SELLER_SLA_NOTE);
  const [businessDescription, setBusinessDescription] = useState("");

  // Step 4: Bank Payout & KYC Documents
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [bankNameSelect, setBankNameSelect] = useState<string>(POPULAR_INDIAN_BANKS[0]);
  const [customBankName, setCustomBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [bankIfscCode, setBankIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");
  const [documents, setDocuments] = useState<UploadedDoc[]>([]);
  const [uploadingKind, setUploadingKind] = useState<DocKind | null>(null);

  // Step 5 & Request state
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftSavedMessage, setDraftSavedMessage] = useState<string | null>(null);

  const [checkingExisting, setCheckingExisting] = useState(true);
  const [existingStatus, setExistingStatus] = useState<Awaited<
    ReturnType<typeof getMyResellerStatus>
  > | null>(null);

  const effectiveBankName =
    bankNameSelect === "Other Bank" ? customBankName.trim() : bankNameSelect;

  useEffect(() => {
    if (session) {
      getMyResellerStatus()
        .then((res) => {
          setExistingStatus(res);
          if (res?.hasProfile) {
            if (res.storeName) setStoreName(res.storeName);
            if (res.legalName && res.legalName !== "Draft Business") setLegalName(res.legalName);
            if (res.businessType) setBusinessType(res.businessType);
            if (res.contactPerson && res.contactPerson !== "Draft Contact")
              setContactPerson(res.contactPerson);
            if (res.contactEmail) setContactEmail(res.contactEmail);
            if (res.contactPhone) setContactPhone(res.contactPhone);
            if (res.panNumber) setPanNumber(res.panNumber);
            setGstRegistered(Boolean(res.gstRegistered));
            if (res.gstin) setGstin(res.gstin);
            if (res.pickupPincode) setPickupPincode(res.pickupPincode);
            if (res.pickupAddressLine1) setPickupAddressLine1(res.pickupAddressLine1);
            if (res.pickupCity) setPickupCity(res.pickupCity);
            if (res.pickupState) setPickupState(res.pickupState);
            if (res.country) setCountry(res.country);
            if (res.fulfillmentMode) {
              setFulfillmentMode(
                res.fulfillmentMode === "cartygo" || res.fulfillmentMode === "cartigo"
                  ? "cartygo"
                  : "reseller"
              );
            }
            if (res.categories && res.categories.length > 0) setCategories(res.categories);
            if (res.monthlyVolumeEst) setMonthlyVolumeEst(res.monthlyVolumeEst);
            if (res.returnPolicyNote) setReturnPolicyNote(res.returnPolicyNote);
            if (res.businessDescription) setBusinessDescription(res.businessDescription);
            if (res.bankAccountHolder) setBankAccountHolder(res.bankAccountHolder);
            if (res.bankName) {
              if ((POPULAR_INDIAN_BANKS as readonly string[]).includes(res.bankName)) {
                setBankNameSelect(res.bankName);
              } else {
                setBankNameSelect("Other Bank");
                setCustomBankName(res.bankName);
              }
            }
            if (res.bankAccountNumber) {
              setBankAccountNumber(res.bankAccountNumber);
              setConfirmAccountNumber(res.bankAccountNumber);
            }
            if (res.bankIfscCode) setBankIfscCode(res.bankIfscCode);
            if (res.upiId) setUpiId(res.upiId);
            if (res.documents && res.documents.length > 0) {
              setDocuments(
                res.documents
                  .filter((d): d is UploadedDoc =>
                    ["pan_card", "gst_certificate", "cancelled_cheque", "brand_auth"].includes(d.kind)
                  )
              );
            }
          } else {
            if (session.user?.name) setContactPerson(session.user.name);
            if (session.user?.email && !/\.(local|admin)$/i.test(session.user.email)) {
              setContactEmail(session.user.email);
            }
          }
        })
        .finally(() => setCheckingExisting(false));
    } else if (sessionStatus !== "loading") {
      setCheckingExisting(false);
    }
  }, [session, sessionStatus]);

  async function lookupPickupPincode(pin: string) {
    const reqId = ++pincodeSeqRef.current;
    setLoadingPincode(true);
    setPincodeHint(null);
    try {
      const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
      const data = await response.json();
      if (pincodeSeqRef.current !== reqId) return;

      if (
        Array.isArray(data) &&
        data[0]?.Status === "Success" &&
        Array.isArray(data[0]?.PostOffice) &&
        data[0].PostOffice.length > 0
      ) {
        const resolved = resolveCityAndStateFromPostOffices(data[0].PostOffice);
        if (resolved.city) setPickupCity(resolved.city);
        if (resolved.state) setPickupState(resolved.state);
        setAvailableAreas(resolved.areas);
        setPickupArea(resolved.area);
        setPincodeHint(`Detected: ${resolved.city}, ${resolved.state}`);
      } else {
        setAvailableAreas([]);
        setPickupArea("");
        setPincodeHint("Pincode not found automatically — enter city & state below.");
      }
    } catch {
      if (pincodeSeqRef.current !== reqId) return;
      setPincodeHint("Could not verify pincode automatically — enter city & state manually.");
    } finally {
      if (pincodeSeqRef.current === reqId) setLoadingPincode(false);
    }
  }

  function handlePincodeChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/\D/g, "").slice(0, 6);
    setPickupPincode(val);
    if (val.length === 6) {
      lookupPickupPincode(val);
    } else {
      pincodeSeqRef.current++;
      setPincodeHint(null);
      setAvailableAreas([]);
      setPickupArea("");
    }
  }

  async function handleDocUpload(kind: DocKind, file?: File | null) {
    if (!file) return;
    setUploadingKind(kind);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        setError(data?.error || "Document upload failed. Use PNG, JPG, or WEBP under 5 MB.");
        return;
      }
      setDocuments((prev) => [
        ...prev.filter((d) => d.kind !== kind),
        { kind, storageKey: data.url },
      ]);
    } catch {
      setError("Document upload failed. Please try again.");
    } finally {
      setUploadingKind(null);
    }
  }

  const readiness = useMemo(() => {
    const step1Ready =
      storeName.trim().length >= 2 &&
      legalName.trim().length >= 2 &&
      contactPerson.trim().length >= 2 &&
      contactPhone.replace(/\D/g, "").length >= 10 &&
      INDIAN_PAN_REGEX.test(panNumber.trim().toUpperCase()) &&
      (!gstRegistered || INDIAN_GSTIN_REGEX.test(gstin.trim().toUpperCase()));

    const step2Ready =
      PINCODE_REGEX.test(pickupPincode.trim()) &&
      pickupAddressLine1.trim().length >= 5 &&
      pickupCity.trim().length >= 2 &&
      pickupState.trim().length >= 2;

    const step3Ready = categories.length >= 1;

    const step4Ready =
      bankAccountHolder.trim().length >= 2 &&
      effectiveBankName.length >= 2 &&
      /^[0-9]{8,20}$/.test(bankAccountNumber.trim()) &&
      bankAccountNumber.trim() === confirmAccountNumber.trim() &&
      INDIAN_IFSC_REGEX.test(bankIfscCode.trim().toUpperCase());

    return { step1Ready, step2Ready, step3Ready, step4Ready };
  }, [
    storeName,
    legalName,
    contactPerson,
    contactPhone,
    panNumber,
    gstRegistered,
    gstin,
    pickupPincode,
    pickupAddressLine1,
    pickupCity,
    pickupState,
    categories,
    bankAccountHolder,
    effectiveBankName,
    bankAccountNumber,
    confirmAccountNumber,
    bankIfscCode,
  ]);

  if (sessionStatus === "loading" || checkingExisting) {
    return (
      <main className="mx-auto flex min-h-[50vh] max-w-2xl items-center justify-center p-6">
        <div className="flex flex-col items-center gap-2">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-navy-900 border-t-transparent" />
          <p className="text-sm font-medium text-navy-600">Loading Cartygo Seller Hub...</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900 text-amber-400">
              <Store className="h-6 w-6" />
            </div>
            <CardTitle>Sign In to Seller Hub</CardTitle>
            <CardDescription>
              Sign in with your Cartygo account to register your store and complete Seller KYC onboarding.
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            <Button
              variant="primary"
              onClick={() => router.push("/login?callbackUrl=/reseller/apply")}
            >
              Sign In to Continue →
            </Button>
          </CardFooter>
        </Card>
      </main>
    );
  }

  if (existingStatus?.hasProfile && existingStatus.status === "APPROVED") {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <Card className="border-emerald-500/40 bg-emerald-50/20 shadow-lg p-8">
          <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl font-bold mb-4">
            ✓
          </div>
          <CardTitle className="text-2xl font-display font-bold text-navy-900">
            Seller Account Already Active
          </CardTitle>
          <CardDescription className="max-w-md mx-auto mt-2 text-sm text-navy-600">
            Your store <strong>{existingStatus.storeName || existingStatus.legalName}</strong> is verified and approved on Cartygo.
          </CardDescription>
          <div className="mt-8 flex justify-center gap-3">
            <Button
              variant="primary"
              onClick={() => router.push("/reseller/dashboard")}
              className="bg-navy-900 text-amber-400 hover:bg-navy-800 font-bold px-6 py-3"
            >
              Open Seller Dashboard →
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  if (existingStatus?.hasProfile && existingStatus.status === "PENDING_REVIEW") {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <Card className="border-amber-400/40 bg-amber-50/20 shadow-lg p-8">
          <div className="mx-auto w-14 h-14 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-2xl mb-4">
            ⏳
          </div>
          <CardTitle className="text-2xl font-display font-bold text-navy-900">
            Seller Verification In Progress
          </CardTitle>
          <CardDescription className="max-w-md mx-auto mt-2 text-sm text-navy-600">
            Your seller KYC application for{" "}
            <strong>{existingStatus.storeName || existingStatus.legalName}</strong> was submitted on{" "}
            {existingStatus.submittedAt
              ? new Date(existingStatus.submittedAt).toLocaleDateString("en-IN")
              : "recently"}
            . Compliance review completes within 24–48 hours.
          </CardDescription>
          <div className="mt-8 flex justify-center gap-3">
            <Button
              variant="primary"
              onClick={() => router.push("/reseller/status")}
              className="bg-navy-900 text-paper hover:bg-navy-800 font-bold px-6 py-3"
            >
              Check Application Status →
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  function handleCategoryToggle(cat: string) {
    if (categories.includes(cat)) {
      if (categories.length > 1) {
        setCategories(categories.filter((c) => c !== cat));
      }
    } else {
      setCategories([...categories, cat]);
    }
  }

  function validateStep(currentStep: StepNum): string | null {
    if (currentStep === 1) {
      if (storeName.trim().length < 2) return "Enter your Seller Display / Store Name.";
      if (legalName.trim().length < 2) return "Enter your Legal Registered Business Name.";
      if (contactPerson.trim().length < 2) return "Enter the Authorised Contact Person Name.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((contactEmail || "").trim()))
        return "Enter a valid Business Email Address.";
      if (contactPhone.replace(/\D/g, "").length < 10)
        return "Enter a valid 10-digit Indian mobile number.";
      if (!INDIAN_PAN_REGEX.test(panNumber.trim().toUpperCase()))
        return "Enter a valid 10-character PAN number (format: ABCDE1234F).";
      if (gstRegistered && !INDIAN_GSTIN_REGEX.test(gstin.trim().toUpperCase()))
        return "Enter a valid 15-character GSTIN (or select Non-GST / Exempted).";
    }

    if (currentStep === 2) {
      if (!PINCODE_REGEX.test(pickupPincode.trim()))
        return "Enter a valid 6-digit Indian pickup pincode.";
      if (pickupAddressLine1.trim().length < 5)
        return "Enter complete Shop / Warehouse Pickup Address.";
      if (pickupCity.trim().length < 2 || pickupState.trim().length < 2)
        return "Enter valid Pickup City and State.";
    }

    if (currentStep === 3) {
      if (categories.length === 0) return "Select at least one selling category.";
    }

    if (currentStep === 4) {
      if (bankAccountHolder.trim().length < 2)
        return "Enter Bank Account Holder Name.";
      if (effectiveBankName.length < 2) return "Select or enter your Bank Name.";
      if (!/^[0-9]{8,20}$/.test(bankAccountNumber.trim()))
        return "Enter a valid Bank Account Number (8–20 digits).";
      if (bankAccountNumber.trim() !== confirmAccountNumber.trim())
        return "Bank Account Number and Confirm Account Number do not match.";
      if (!INDIAN_IFSC_REGEX.test(bankIfscCode.trim().toUpperCase()))
        return "Enter a valid 11-character IFSC Code (e.g. SBIN0001234).";
    }

    return null;
  }

  function goToNextStep() {
    const err = validateStep(step);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setStep((step + 1) as StepNum);
  }

  function buildPayload(includeTerms: boolean) {
    const composedAddress =
      pickupArea && !pickupAddressLine1.toLowerCase().includes(pickupArea.toLowerCase())
        ? `${pickupAddressLine1.trim()}, ${pickupArea}`
        : pickupAddressLine1.trim();

    return {
      storeName: storeName.trim(),
      legalName: legalName.trim(),
      contactPerson: contactPerson.trim(),
      contactEmail: (contactEmail || session?.user?.email || "").trim(),
      contactPhone: contactPhone.trim(),
      country,
      businessType,
      gstRegistered,
      gstin: gstRegistered ? gstin.trim().toUpperCase() : undefined,
      panNumber: panNumber.trim().toUpperCase(),
      pickupAddressLine1: composedAddress,
      pickupCity: pickupCity.trim(),
      pickupState: pickupState.trim(),
      pickupPincode: pickupPincode.trim(),
      bankAccountHolder: bankAccountHolder.trim(),
      bankName: effectiveBankName,
      bankAccountNumber: bankAccountNumber.trim(),
      bankIfscCode: bankIfscCode.trim().toUpperCase(),
      upiId: upiId.trim() || undefined,
      fulfillmentMode,
      categories,
      monthlyVolumeEst: monthlyVolumeEst > 0 ? monthlyVolumeEst : undefined,
      returnPolicyNote: returnPolicyNote.trim() || DEFAULT_SELLER_SLA_NOTE,
      businessDescription: businessDescription.trim() || undefined,
      documents,
      agreedToTerms: includeTerms,
    };
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    setError(null);
    setDraftSavedMessage(null);

    try {
      const res = await saveResellerApplicationDraft(buildPayload(false));
      if (!res.ok) {
        setError(res.error || "Failed to save draft.");
      } else {
        setDraftSavedMessage("Progress saved as draft! You can resume anytime.");
        setTimeout(() => setDraftSavedMessage(null), 4000);
      }
    } catch (err: any) {
      setError(err?.message || "Could not save draft right now.");
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    for (const checkStep of [1, 2, 3, 4] as StepNum[]) {
      const err = validateStep(checkStep);
      if (err) {
        setError(`Step ${checkStep}: ${err}`);
        setStep(checkStep);
        return;
      }
    }

    if (!agreedToTerms) {
      setError("Please accept the Cartygo Seller Agreement & Service SLA terms before submitting.");
      return;
    }

    setLoading(true);
    try {
      const res = await submitResellerApplication(buildPayload(true));
      if (!res.ok) {
        setError(res.error || "Failed to submit application.");
      } else {
        router.push("/reseller/status");
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred while submitting.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Amazon / Flipkart Style Seller Hub Header */}
      <div className="rounded-2xl bg-navy-900 text-white p-6 sm:p-8 shadow-md border border-navy-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300 border border-amber-400/25">
              <Store className="h-3.5 w-3.5" />
              <span>Cartygo Seller Hub Onboarding</span>
            </span>
            <h1 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-white">
              Register Your Seller Account &amp; Start Selling
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-navy-200">
              Complete Business KYC (PAN/GST), Warehouse Pickup, Catalog &amp; Bank Payout details in 5 quick steps.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <span className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3.5 py-2 font-bold text-emerald-300">
              0% Launch Commission
            </span>
            <span className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 font-semibold text-white">
              Verified in 24–48h
            </span>
          </div>
        </div>

        {/* 5-Step Progress Strip */}
        <div className="mt-6 grid grid-cols-5 gap-2 pt-5 border-t border-white/10">
          {STEPS.map((s) => {
            const active = step === s.num;
            const completed = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num < step) {
                    setError(null);
                    setStep(s.num);
                  }
                }}
                className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "bg-amber-400 text-navy-900 font-bold"
                    : completed
                    ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                    : "bg-white/5 text-navy-300 cursor-default"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    active
                      ? "bg-navy-900 text-amber-400"
                      : completed
                      ? "bg-emerald-500 text-white"
                      : "bg-white/10 text-navy-200"
                  }`}
                >
                  {completed ? "✓" : s.num}
                </span>
                <span className="hidden md:inline text-xs truncate">{s.label}</span>
                <span className="md:hidden text-[11px] truncate">{s.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {existingStatus?.hasProfile && existingStatus.status === "INFO_REQUESTED" && (
        <div className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-xs text-amber-900">
          <strong>Action Required by Cartygo Team:</strong> Review and update your KYC/pickup/bank information below, then submit to re-verify your seller account.
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-danger/10 border border-danger/25 p-4 text-xs font-semibold text-danger">
          ⚠️ {error}
        </div>
      )}

      {draftSavedMessage && (
        <div className="rounded-xl bg-success/10 border border-success/25 p-4 text-xs font-semibold text-success">
          ✓ {draftSavedMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Form Column */}
        <Card className="lg:col-span-8 shadow-sm">
          <form onSubmit={handleSubmit}>
            {/* STEP 1: Business & Tax KYC */}
            {step === 1 && (
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-3 border-b border-line pb-4">
                  <div className="w-9 h-9 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center shrink-0">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Step 1: Seller Store &amp; Tax KYC (PAN / GSTIN)</CardTitle>
                    <CardDescription>
                      Your Store Display Name appears to Cartygo shoppers; Legal Name, PAN &amp; GSTIN are verified by compliance.
                    </CardDescription>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Store / Display Name *
                    </label>
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="e.g. Royal Electronics Hub"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                    <p className="mt-1 text-[11px] text-navy-400">Shown on product pages as &quot;Sold by Store Name&quot;</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Legal Business Name (Per PAN) *
                    </label>
                    <input
                      type="text"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="e.g. Royal Electronics Pvt. Ltd."
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Business Entity Type *
                    </label>
                    <select
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    >
                      {SELLER_BUSINESS_TYPES.slice(0, 5).map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Authorised Contact Person *
                    </label>
                    <input
                      type="text"
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      placeholder="e.g. Rohit Verma"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Business Email Address *
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="seller@yourstore.in"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Mobile Number (WhatsApp &amp; Pickup Alerts) *
                    </label>
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      PAN Number (Business / Proprietor) *
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="ABCDE1234F"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      GST Registration Status *
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setGstRegistered(true)}
                        className={`flex-1 rounded-card border px-3 py-2 text-xs font-bold transition-colors ${
                          gstRegistered
                            ? "border-navy-900 bg-navy-900 text-white"
                            : "border-line bg-white text-navy-600"
                        }`}
                      >
                        I have GSTIN
                      </button>
                      <button
                        type="button"
                        onClick={() => setGstRegistered(false)}
                        className={`flex-1 rounded-card border px-3 py-2 text-xs font-bold transition-colors ${
                          !gstRegistered
                            ? "border-navy-900 bg-navy-900 text-white"
                            : "border-line bg-white text-navy-600"
                        }`}
                      >
                        Exempt / Non-GST
                      </button>
                    </div>
                  </div>

                  {gstRegistered && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                        15-Digit GSTIN Number *
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                        placeholder="07ABCDE1234F1Z5"
                        className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-ink outline-none focus:border-navy-400"
                      />
                    </div>
                  )}
                </div>
              </CardContent>
            )}

            {/* STEP 2: Pickup Address & Fulfillment */}
            {step === 2 && (
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-3 border-b border-line pb-4">
                  <div className="w-9 h-9 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center shrink-0">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Step 2: Warehouse / Pickup Address &amp; Dispatch</CardTitle>
                    <CardDescription>
                      Couriers collect sold orders from this address. Enter your 6-digit pincode to auto-detect city &amp; state.
                    </CardDescription>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1 flex justify-between">
                      <span>Pickup Pincode *</span>
                      {loadingPincode && (
                        <span className="text-[10px] text-amber-600 font-bold animate-pulse">
                          Detecting...
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={pickupPincode}
                      onChange={handlePincodeChange}
                      placeholder="e.g. 201301"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono tracking-widest text-ink outline-none focus:border-navy-400"
                    />
                    {pincodeHint && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          pincodeHint.startsWith("Detected:") ? "text-success" : "text-amber-700"
                        }`}
                      >
                        {pincodeHint}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Country *
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    >
                      <option value="IN">India (INR ₹)</option>
                      <option value="US">United States</option>
                      <option value="GB">United Kingdom</option>
                    </select>
                  </div>

                  {availableAreas.length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                        Area / Locality (Detected)
                      </label>
                      <select
                        value={pickupArea}
                        onChange={(e) => setPickupArea(e.target.value)}
                        className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                      >
                        {availableAreas.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Shop / Warehouse / Building Address *
                    </label>
                    <input
                      type="text"
                      value={pickupAddressLine1}
                      onChange={(e) => setPickupAddressLine1(e.target.value)}
                      placeholder="Shop / Plot No., Floor, Market / Industrial Area"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      City / District *
                    </label>
                    <input
                      type="text"
                      value={pickupCity}
                      onChange={(e) => setPickupCity(e.target.value)}
                      placeholder="City"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      State *
                    </label>
                    <input
                      type="text"
                      value={pickupState}
                      onChange={(e) => setPickupState(e.target.value)}
                      placeholder="State"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-2">
                    Fulfillment Mode *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`flex items-start gap-3 rounded-xl border-2 p-3.5 cursor-pointer transition-all ${
                        fulfillmentMode === "reseller"
                          ? "border-navy-900 bg-navy-50/50"
                          : "border-line hover:border-navy-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="fulfillment"
                        checked={fulfillmentMode === "reseller"}
                        onChange={() => setFulfillmentMode("reseller")}
                        className="mt-0.5 accent-navy-900"
                      />
                      <div>
                        <p className="text-sm font-bold text-ink">Easy Ship / Seller Dispatch</p>
                        <p className="text-xs text-navy-600 mt-0.5">
                          You pack products after Pre-Delivery Quality Check; courier picks up from your address.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 rounded-xl border-2 p-3.5 cursor-pointer transition-all ${
                        fulfillmentMode === "cartygo"
                          ? "border-navy-900 bg-navy-50/50"
                          : "border-line hover:border-navy-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="fulfillment"
                        checked={fulfillmentMode === "cartygo"}
                        onChange={() => setFulfillmentMode("cartygo")}
                        className="mt-0.5 accent-navy-900"
                      />
                      <div>
                        <p className="text-sm font-bold text-ink">Fulfilled by Cartygo (Express)</p>
                        <p className="text-xs text-navy-600 mt-0.5">
                          Send stock to Cartygo hubs for automated QC inspection &amp; fastest delivery.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              </CardContent>
            )}

            {/* STEP 3: Catalog & Service SLA */}
            {step === 3 && (
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-3 border-b border-line pb-4">
                  <div className="w-9 h-9 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center shrink-0">
                    <PackageCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Step 3: Product Categories &amp; Service Standards</CardTitle>
                    <CardDescription>
                      Choose the categories you will list and confirm Cartygo&apos;s delivery &amp; quality SLA.
                    </CardDescription>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-2">
                    Primary Selling Categories * (Select at least 1)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SELLER_CATEGORY_OPTIONS.map((cat) => {
                      const isSelected = categories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleCategoryToggle(cat)}
                          className={`rounded-card border p-2.5 text-xs font-semibold text-left transition-colors ${
                            isSelected
                              ? "bg-navy-900 text-paper border-navy-900"
                              : "bg-white text-navy-600 border-line hover:border-navy-400"
                          }`}
                        >
                          {isSelected ? "✓ " : "+ "}
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Estimated Monthly Orders (Units)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={monthlyVolumeEst}
                      onChange={(e) => setMonthlyVolumeEst(parseInt(e.target.value, 10) || 1)}
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900">
                    <p className="font-bold">Cartygo Delivery &amp; Return SLA</p>
                    <p className="mt-0.5 leading-relaxed">
                      Every order requires pre-delivery Quality Check, dispatch within 48h (delivered within 7 days), and honors 72h replacement/return.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                    Return &amp; Quality Commitment Note
                  </label>
                  <textarea
                    rows={2}
                    value={returnPolicyNote}
                    onChange={(e) => setReturnPolicyNote(e.target.value)}
                    className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                    About Your Business &amp; Brand Sourcing
                  </label>
                  <textarea
                    rows={3}
                    value={businessDescription}
                    onChange={(e) => setBusinessDescription(e.target.value)}
                    placeholder="Share your brand ownership, distributor partnerships, GST warehouse setup, or catalog count..."
                    className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>
              </CardContent>
            )}

            {/* STEP 4: Bank Account & KYC Documents */}
            {step === 4 && (
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-3 border-b border-line pb-4">
                  <div className="w-9 h-9 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center shrink-0">
                    <CreditCard className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Step 4: Bank Payout Account &amp; Verification Documents</CardTitle>
                    <CardDescription>
                      Order settlements are credited directly to your registered business bank account via NEFT/IMPS.
                    </CardDescription>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Account Holder Name *
                    </label>
                    <input
                      type="text"
                      value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      placeholder="Same as Business / Proprietor Name"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Bank Name *
                    </label>
                    <select
                      value={bankNameSelect}
                      onChange={(e) => setBankNameSelect(e.target.value)}
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    >
                      {POPULAR_INDIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>

                  {bankNameSelect === "Other Bank" && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                        Specify Bank Name *
                      </label>
                      <input
                        type="text"
                        value={customBankName}
                        onChange={(e) => setCustomBankName(e.target.value)}
                        placeholder="Enter exact bank name"
                        className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Bank Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={bankAccountNumber}
                      onChange={(e) =>
                        setBankAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 20))
                      }
                      placeholder="Enter 8–20 digit account number"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Re-enter Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={confirmAccountNumber}
                      onChange={(e) =>
                        setConfirmAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 20))
                      }
                      placeholder="Confirm account number"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono text-ink outline-none focus:border-navy-400"
                    />
                    {confirmAccountNumber &&
                      bankAccountNumber !== confirmAccountNumber && (
                        <p className="mt-1 text-[11px] font-semibold text-danger">
                          Account numbers do not match.
                        </p>
                      )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      IFSC Code *
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      value={bankIfscCode}
                      onChange={(e) => setBankIfscCode(e.target.value.toUpperCase())}
                      placeholder="SBIN0001234"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-ink outline-none focus:border-navy-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                      Business UPI ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="store@okhdfcbank"
                      className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-navy-400"
                    />
                  </div>
                </div>

                {/* KYC Document Uploads */}
                <div className="pt-2 border-t border-line space-y-3">
                  <p className="text-xs font-bold text-ink uppercase tracking-wider">
                    KYC Documents (Speeds Up Approval)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {DOC_SLOTS.map((slot) => {
                      const existingDoc = documents.find((d) => d.kind === slot.kind);
                      const isUploading = uploadingKind === slot.kind;
                      return (
                        <div
                          key={slot.kind}
                          className="rounded-xl border border-line bg-paper/60 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-ink">{slot.label}</span>
                            {existingDoc && (
                              <span className="rounded-full bg-success/15 text-success px-2 py-0.5 text-[10px] font-bold">
                                ✓ Uploaded
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-navy-500">{slot.hint}</p>
                          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-navy-400 cursor-pointer">
                            {isUploading ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Uploading...</span>
                              </>
                            ) : (
                              <>
                                <Upload className="h-3.5 w-3.5 text-amber-600" />
                                <span>{existingDoc ? "Replace Image" : "Upload Photo"}</span>
                              </>
                            )}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              disabled={Boolean(uploadingKind)}
                              onChange={(e) => handleDocUpload(slot.kind, e.target.files?.[0])}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            )}

            {/* STEP 5: Review & Submit */}
            {step === 5 && (
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-3 border-b border-line pb-4">
                  <div className="w-9 h-9 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center shrink-0">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Step 5: Review Application &amp; Agree to Seller Terms</CardTitle>
                    <CardDescription>
                      Confirm your store, tax KYC, pickup warehouse, and payout account before submitting.
                    </CardDescription>
                  </div>
                </div>

                {/* Review Summary Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-line bg-paper/60 p-3.5 space-y-1">
                    <div className="flex items-center justify-between border-b border-line pb-1 mb-1">
                      <span className="font-bold text-ink">1. Store &amp; Tax KYC</span>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="text-[11px] font-bold text-amber-700 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                    <p><strong>Store:</strong> {storeName}</p>
                    <p><strong>Legal Name:</strong> {legalName}</p>
                    <p><strong>Entity:</strong> {businessType}</p>
                    <p><strong>PAN:</strong> <span className="font-mono">{panNumber}</span></p>
                    <p>
                      <strong>GST:</strong>{" "}
                      <span className="font-mono">
                        {gstRegistered ? gstin : "Exempt / Non-GST"}
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-line bg-paper/60 p-3.5 space-y-1">
                    <div className="flex items-center justify-between border-b border-line pb-1 mb-1">
                      <span className="font-bold text-ink">2. Pickup &amp; Dispatch</span>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="text-[11px] font-bold text-amber-700 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                    <p>{pickupAddressLine1}</p>
                    <p>
                      {pickupCity}, {pickupState} — <span className="font-mono">{pickupPincode}</span>
                    </p>
                    <p>
                      <strong>Model:</strong>{" "}
                      {fulfillmentMode === "cartygo"
                        ? "Fulfilled by Cartygo"
                        : "Easy Ship / Seller Dispatch"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-line bg-paper/60 p-3.5 space-y-1">
                    <div className="flex items-center justify-between border-b border-line pb-1 mb-1">
                      <span className="font-bold text-ink">3. Catalog &amp; SLA</span>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="text-[11px] font-bold text-amber-700 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                    <p><strong>Categories:</strong> {categories.join(", ")}</p>
                    <p><strong>Est. Monthly Volume:</strong> {monthlyVolumeEst} units</p>
                  </div>

                  <div className="rounded-xl border border-line bg-paper/60 p-3.5 space-y-1">
                    <div className="flex items-center justify-between border-b border-line pb-1 mb-1">
                      <span className="font-bold text-ink">4. Bank &amp; KYC Docs</span>
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="text-[11px] font-bold text-amber-700 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                    <p><strong>Holder:</strong> {bankAccountHolder}</p>
                    <p><strong>Bank:</strong> {effectiveBankName}</p>
                    <p>
                      <strong>A/C:</strong>{" "}
                      <span className="font-mono">••••{bankAccountNumber.slice(-4)}</span> •{" "}
                      <span className="font-mono">{bankIfscCode}</span>
                    </p>
                    <p><strong>Documents Uploaded:</strong> {documents.length}</p>
                  </div>
                </div>

                {/* Agreements */}
                <div className="rounded-card bg-navy-50 border border-line p-4 space-y-2.5 text-xs text-navy-700">
                  <p>
                    • <strong>100% Authentic Inventory:</strong> Only genuine, brand-authorized goods may be listed on Cartygo.
                  </p>
                  <p>
                    • <strong>Pre-Delivery Quality Check &amp; 7-Day SLA:</strong> Sellers must verify product quality before dispatch and honor 72-hour post-delivery replacement/return requests.
                  </p>
                  <p>
                    • <strong>0% Commission Launch Benefit:</strong> Automated escrow payouts settled straight to your registered bank account.
                  </p>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-line cursor-pointer hover:bg-navy-50/60">
                  <input
                    type="checkbox"
                    checked={agreedToTerms}
                    onChange={(e) => setAgreedToTerms(e.target.checked)}
                    className="mt-0.5 rounded border-line text-navy-900 focus:ring-navy-400"
                  />
                  <span className="text-xs font-medium text-ink">
                    I certify that all business KYC, PAN/GST, pickup warehouse, and bank details submitted belong to me / my registered entity, and I agree to the Cartygo Seller Agreement &amp; Service SLA.
                  </span>
                </label>
              </CardContent>
            )}

            {/* Form Navigation Footer */}
            <CardFooter className="justify-between border-t border-line pt-4">
              <div className="flex items-center gap-2">
                {step > 1 && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setError(null);
                      setStep((step - 1) as StepNum);
                    }}
                  >
                    ← Back
                  </Button>
                )}
                <Button
                  type="button"
                  variant="tertiary"
                  loading={savingDraft}
                  onClick={handleSaveDraft}
                  className="text-xs text-navy-600 hover:text-ink"
                >
                  Save Draft
                </Button>
              </div>

              <div>
                {step < 5 ? (
                  <Button type="button" variant="primary" onClick={goToNextStep}>
                    Save &amp; Continue →
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    variant="primary"
                    loading={loading}
                    className="bg-amber-500 text-navy-900 hover:bg-amber-400 font-bold px-6"
                  >
                    Launch Seller Application →
                  </Button>
                )}
              </div>
            </CardFooter>
          </form>
        </Card>

        {/* Right Sidebar: Amazon / Flipkart Style Onboarding Checklist */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <Card className="border-line shadow-sm">
            <CardHeader className="border-b border-line pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-success" />
                <span>Seller Readiness Checklist</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Complete all 4 verification pillars to go live
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              {[
                { label: "Store Name, PAN & GSTIN", done: readiness.step1Ready, target: 1 as StepNum },
                { label: "Warehouse Pickup Pincode", done: readiness.step2Ready, target: 2 as StepNum },
                { label: "Selling Categories & SLA", done: readiness.step3Ready, target: 3 as StepNum },
                { label: "Bank Account & IFSC Setup", done: readiness.step4Ready, target: 4 as StepNum },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep(item.target);
                  }}
                  className="w-full flex items-center justify-between rounded-xl border border-line bg-paper/60 px-3 py-2.5 text-left hover:border-navy-300 transition-colors"
                >
                  <span className="font-semibold text-ink">{item.label}</span>
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                  ) : (
                    <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Pending
                    </span>
                  )}
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-navy-50/70 border-line">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Headphones className="h-4 w-4 text-amber-600" />
                <span>Need Onboarding Help?</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-navy-600">
              <p>
                Our Seller Support team helps with GST setup, pickup verification &amp; catalog bulk upload.
              </p>
              <p className="font-mono font-semibold text-ink">+91 8826817677 • +91 8840108332</p>
              <Link
                href="/support"
                className="inline-flex items-center gap-1 font-bold text-amber-700 hover:underline"
              >
                <span>Open Seller &amp; Customer Care →</span>
              </Link>
            </CardContent>
          </Card>
        </aside>
      </div>
    </main>
  );
}
