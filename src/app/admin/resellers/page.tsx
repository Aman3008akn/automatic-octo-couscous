"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getAdminResellerApplications, getApprovedResellersAdmin } from "@/server/admin-resellers";
import {
  clearResellerApplications,
  decideResellerApplication,
  deleteResellerApplication,
} from "@/server/reseller-applications";
import { saveResellerPickupPinForAdmin } from "@/server/delivery-actions";
import { PickupPin } from "@/components/storefront/pickup-pin";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import type { ResellerStatus } from "@prisma/client";

type ApplicationItem = Awaited<ReturnType<typeof getAdminResellerApplications>>[number];
type ApprovedSeller = Awaited<ReturnType<typeof getApprovedResellersAdmin>>[number];

const STATUS_TABS: readonly (ResellerStatus | "ALL")[] = [
  "ALL",
  "PENDING_REVIEW",
  "INFO_REQUESTED",
  "APPROVED",
  "REJECTED",
  "DRAFT",
];

export default function AdminResellersQueuePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [approvedSellers, setApprovedSellers] = useState<ApprovedSeller[]>([]);
  const [statusFilter, setStatusFilter] = useState<ResellerStatus | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedApp, setSelectedApp] = useState<ApplicationItem | null>(null);

  // Decision Modal Form State
  const [internalNotes, setInternalNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Delete / Bulk Clear State
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function loadQueue(silent = false) {
    if (!silent) setLoading(true);
    setLoadError(null);
    Promise.all([
      getAdminResellerApplications(statusFilter, searchQuery),
      getApprovedResellersAdmin(),
    ])
      .then(([res, sellers]) => {
        const data = res || [];
        setApplications(data);
        setApprovedSellers(sellers || []);
        setSelectedApp((prev) => {
          if (!prev) return null;
          return data.find((a) => a?.id === prev.id) ?? null;
        });
      })
      .catch((err: any) => {
        console.error("Failed to load applications queue:", err);
        if (!silent) setLoadError(err?.message || "Failed to load reseller applications. You may not have administrative privileges.");
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }

  useEffect(() => {
    setConfirmClearAll(false);
    setConfirmDeleteId(null);
    loadQueue();
  }, [statusFilter, searchQuery]);

  useRealtimeRefresh(["resellers"], () => {
    loadQueue(true);
  });

  function handleOpenDrawer(app: ApplicationItem) {
    setSelectedApp(app);
    setInternalNotes(app.internalNotes ?? "");
    setRejectionReason(app.rejectionReason ?? "");
    setDecisionError(null);
    setConfirmDeleteId(null);
  }

  async function handleDecision(decision: "APPROVED" | "REJECTED" | "INFO_REQUESTED") {
    if (!selectedApp) return;

    if (decision === "REJECTED" && !rejectionReason.trim()) {
      setDecisionError("Please provide a decision reason for rejecting the application.");
      return;
    }

    setDecisionLoading(true);
    setDecisionError(null);

    try {
      const res = await decideResellerApplication({
        applicationId: selectedApp.id,
        decision,
        reason: rejectionReason || undefined,
        internalNotes: internalNotes || undefined,
      });

      if (!res || !res.ok) {
        setDecisionError(res?.error || "An unexpected error occurred. Please try again.");
      } else {
        setSelectedApp(null);
        loadQueue();
        router.refresh();
      }
    } catch (err: any) {
      setDecisionError(err?.message || "Failed to process the decision.");
    } finally {
      setDecisionLoading(false);
    }
  }

  async function handleDeleteSingle(applicationId: string) {
    setDeletingId(applicationId);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await deleteResellerApplication({ applicationId });
      if (!res.ok) {
        setActionError(res.error);
      } else {
        setConfirmDeleteId(null);
        if (selectedApp?.id === applicationId) {
          setSelectedApp(null);
        }
        const profileNote =
          res.resetProfiles > 0
            ? ` and reset ${res.resetProfiles} empty applicant profile`
            : "";
        setActionNotice(`Deleted 1 application form${profileNote}.`);
        loadQueue();
        router.refresh();
      }
    } catch (err: any) {
      setActionError(err?.message || "Failed to delete application form.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleClearQueue() {
    setClearingAll(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await clearResellerApplications({ statusFilter, searchQuery });
      if (!res.ok) {
        setActionError(res.error);
      } else {
        setConfirmClearAll(false);
        setSelectedApp(null);
        const profileNote =
          res.resetProfiles > 0
            ? ` and reset ${res.resetProfiles} empty applicant profile(s)`
            : "";
        setActionNotice(
          `Cleared ${res.deletedApplications} application form(s)${profileNote}.`
        );
        loadQueue();
        router.refresh();
      }
    } catch (err: any) {
      setActionError(err?.message || "Failed to clear reseller applications.");
    } finally {
      setClearingAll(false);
    }
  }

  const isFiltered = statusFilter !== "ALL" || searchQuery.trim().length > 0;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-medium text-amber-500 uppercase tracking-wider">Admin Moderation Queue</span>
            <LiveStatusBadge />
          </div>
          <h1 className="text-3xl font-display font-bold text-ink">Reseller Applications</h1>
        </div>

        {/* Search & Clear Queue Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="w-full sm:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search legal name, email, ID..."
              className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-navy-400"
            />
          </div>

          <Button
            variant="destructive"
            disabled={loading || clearingAll || applications.length === 0}
            onClick={() => {
              setConfirmClearAll(true);
              setActionError(null);
            }}
            className="text-xs whitespace-nowrap"
          >
            {isFiltered ? `Clear Filtered (${applications.length})` : `Clear All Forms (${applications.length})`}
          </Button>
        </div>
      </div>

      {/* Inline Bulk Clear Confirmation Banner */}
      {confirmClearAll && (
        <div className="mb-6 rounded-card border border-danger/30 bg-danger/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-danger">
              Confirm clearing {applications.length} reseller application form{applications.length === 1 ? "" : "s"}?
            </p>
            <p className="text-xs text-navy-700">
              Removes {isFiltered ? "currently filtered" : "all"} application forms from the queue. Empty applicant profiles (0 products &amp; 0 orders) reset to CUSTOMER; sellers with products remain active.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              disabled={clearingAll}
              onClick={() => setConfirmClearAll(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={clearingAll}
              onClick={handleClearQueue}
              className="text-xs font-semibold"
            >
              Confirm Clear ({applications.length})
            </Button>
          </div>
        </div>
      )}

      {/* Action Feedback Banners */}
      {actionNotice && (
        <div className="mb-6 rounded-card border border-success/30 bg-success/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-success font-medium">
          <span>✓ {actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-navy-600 hover:text-ink font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div className="mb-6 rounded-card border border-danger/30 bg-danger/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-danger font-medium">
          <span>⚠️ {actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-navy-600 hover:text-ink font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-line pb-3">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setStatusFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
              statusFilter === tab
                ? "bg-navy-900 text-paper font-semibold shadow-sm"
                : "bg-navy-50 text-navy-600 hover:bg-navy-100"
            }`}
          >
            {tab === "ALL" ? "All Applications" : tab.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      {/* Main Grid View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Applications List */}
        <div className={selectedApp ? "lg:col-span-2" : "lg:col-span-3"}>
          <Card>
            <CardHeader className="border-b border-line pb-3">
              <CardTitle className="text-lg">Applications ({applications?.length || 0})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <p className="p-6 text-center text-xs text-navy-600 animate-pulse">Loading reseller applications...</p>
              ) : loadError ? (
                <div className="p-12 text-center text-navy-600">
                  <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-danger/10 text-danger font-bold text-lg">
                    ⚠️
                  </div>
                  <p className="text-sm font-semibold text-danger">{loadError}</p>
                  <p className="text-xs text-navy-500 mt-1">Please ensure you are signed in with an administrative account.</p>
                  <Button
                    variant="secondary"
                    onClick={() => loadQueue()}
                    className="mt-4 text-xs font-semibold"
                  >
                    Retry Loading Queue
                  </Button>
                </div>
              ) : !applications || applications.length === 0 ? (
                <div className="p-12 text-center text-navy-600">
                  <p className="text-sm font-semibold">No applications found in this queue.</p>
                  <p className="text-xs text-navy-400 mt-1">Try clearing your search query or status filter.</p>
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {applications.map((app) => (
                    <div
                      key={app?.id}
                      onClick={() => handleOpenDrawer(app)}
                      className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-navy-50/50 cursor-pointer transition-colors ${
                        selectedApp?.id === app.id ? "bg-navy-50 border-l-4 border-navy-900" : ""
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-ink text-sm">
                            {app.profile.storeName || app.profile.legalName}
                          </p>
                          <StatusBadge status={app.status} />
                          {app.profile.panNumber && (
                            <span className="rounded bg-navy-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-navy-700 border border-line">
                              PAN: {app.profile.panNumber}
                            </span>
                          )}
                          {app.profile.gstRegistered && app.profile.gstin && (
                            <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                              GST: {app.profile.gstin}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-navy-600">
                          Legal: {app.profile.legalName} • Contact: {app.profile.contactPerson} ({app.profile.contactEmail})
                        </p>
                        <p className="text-[11px] text-navy-400 font-mono">
                          Categories: {app.categories.join(", ") || "General"} •{" "}
                          {app.profile.pickupCity
                            ? `${app.profile.pickupCity} (${app.profile.pickupPincode})`
                            : `${app.profile.businessType} (${app.profile.country})`}
                        </p>
                      </div>

                      <div className="text-right flex sm:flex-col items-center sm:items-end justify-between gap-2">
                        <span className="text-[11px] font-mono text-navy-400">
                          {new Date(app.createdAt).toLocaleDateString()}
                        </span>
                        <div
                          className="flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {confirmDeleteId === app.id ? (
                            <>
                              <Button
                                variant="destructive"
                                loading={deletingId === app.id}
                                onClick={() => handleDeleteSingle(app.id)}
                                className="text-xs py-1 px-2.5"
                              >
                                Confirm
                              </Button>
                              <Button
                                variant="secondary"
                                disabled={deletingId === app.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-xs py-1 px-2.5"
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="tertiary"
                              onClick={() => setConfirmDeleteId(app.id)}
                              className="text-xs py-1 px-2.5 text-danger hover:bg-danger/10"
                            >
                              Delete
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            onClick={() => handleOpenDrawer(app)}
                            className="text-xs py-1 px-3"
                          >
                            Review →
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Selected Application Detail Drawer / Panel */}
        {selectedApp && (
          <div className="lg:col-span-1">
            <Card className="sticky top-20 border-navy-300 shadow-xl">
              <CardHeader className="flex flex-row items-center justify-between border-b border-line pb-3">
                <div>
                  <CardTitle className="text-base font-bold">{selectedApp.profile.legalName}</CardTitle>
                  <CardDescription className="text-xs font-mono">ID: {selectedApp.id.slice(0, 14)}...</CardDescription>
                </div>
                <button
                  onClick={() => setSelectedApp(null)}
                  className="rounded-full p-1 text-navy-400 hover:text-ink hover:bg-navy-100"
                >
                  ✕
                </button>
              </CardHeader>

              <CardContent className="pt-4 space-y-4 max-h-[calc(100vh-14rem)] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-600">Application Status:</span>
                  <StatusBadge status={selectedApp.status} />
                </div>

                {decisionError && (
                  <div className="rounded-card bg-danger/10 border border-danger/20 p-3 text-xs text-danger font-medium">
                    ⚠️ {decisionError}
                  </div>
                )}

                {/* Business & Tax KYC Summary */}
                <div className="rounded-card bg-navy-50/60 p-3 text-xs space-y-1.5 border border-line">
                  <p className="font-semibold text-navy-900 border-b border-line pb-1">Store &amp; Tax KYC</p>
                  {selectedApp.profile.storeName && (
                    <p><span className="text-navy-600">Store Name:</span> {selectedApp.profile.storeName}</p>
                  )}
                  <p><span className="text-navy-600">Legal Name:</span> {selectedApp.profile.legalName}</p>
                  <p><span className="text-navy-600">Contact:</span> {selectedApp.profile.contactPerson}</p>
                  <p><span className="text-navy-600">Email:</span> {selectedApp.profile.contactEmail}</p>
                  <p><span className="text-navy-600">Phone:</span> {selectedApp.profile.contactPhone}</p>
                  <p><span className="text-navy-600">Entity / Country:</span> {selectedApp.profile.businessType} ({selectedApp.profile.country})</p>
                  <p><span className="text-navy-600">PAN:</span> <span className="font-mono font-semibold">{selectedApp.profile.panNumber || "Not provided"}</span></p>
                  <p>
                    <span className="text-navy-600">GSTIN:</span>{" "}
                    <span className="font-mono font-semibold">
                      {selectedApp.profile.gstRegistered
                        ? selectedApp.profile.gstin || "Missing"
                        : "Non-GST / Exempted"}
                    </span>
                  </p>
                  <p><span className="text-navy-600">Fulfillment:</span> {selectedApp.profile.fulfillmentMode}</p>
                </div>

                {/* Pickup & Bank Details */}
                {(selectedApp.profile.pickupAddressLine1 || selectedApp.profile.bankAccountNumber) && (
                  <div className="rounded-card bg-paper/70 p-3 text-xs space-y-1.5 border border-line">
                    <p className="font-semibold text-navy-900 border-b border-line pb-1">Pickup &amp; Settlement Bank</p>
                    {selectedApp.profile.pickupAddressLine1 && (
                      <p>
                        <span className="text-navy-600">Pickup:</span> {selectedApp.profile.pickupAddressLine1},{" "}
                        {selectedApp.profile.pickupCity}, {selectedApp.profile.pickupState}{" "}
                        {selectedApp.profile.pickupPincode ? `(${selectedApp.profile.pickupPincode})` : ""}
                      </p>
                    )}
                    {selectedApp.profile.bankAccountNumber && (
                      <>
                        <p><span className="text-navy-600">Account Holder:</span> {selectedApp.profile.bankAccountHolder}</p>
                        <p>
                          <span className="text-navy-600">Bank / IFSC:</span> {selectedApp.profile.bankName} •{" "}
                          <span className="font-mono font-semibold">{selectedApp.profile.bankIfscCode}</span>
                        </p>
                        <p>
                          <span className="text-navy-600">Account #:</span>{" "}
                          <span className="font-mono font-semibold">{selectedApp.profile.bankAccountNumber}</span>
                        </p>
                        {selectedApp.profile.upiId && (
                          <p><span className="text-navy-600">UPI ID:</span> <span className="font-mono">{selectedApp.profile.upiId}</span></p>
                        )}
                      </>
                    )}
                  </div>
                )}

                {selectedApp.profile.status === "APPROVED" && (
                  <PickupPin
                    compact
                    initial={selectedApp.profile.pickupPincode ?? ""}
                    title="Seller Pickup PIN"
                    description={selectedApp.profile.pickupPincode
                      ? "Dispatch PIN used for distance-based delivery charges."
                      : "No pickup PIN saved. Standard ₹99 shipping applies until set."}
                    action={(pin) => saveResellerPickupPinForAdmin(selectedApp.profile.id, pin)}
                    onSaved={() => loadQueue()}
                  />
                )}

                {/* Uploaded KYC Documents */}
                {selectedApp.profile.documents.length > 0 && (
                  <div className="text-xs space-y-1.5">
                    <p className="font-semibold text-navy-900">Uploaded KYC Documents:</p>
                    <div className="space-y-1">
                      {selectedApp.profile.documents.map((doc) => (
                        <a
                          key={doc.id}
                          href={doc.storageKey}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between rounded-card border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 hover:bg-navy-50"
                        >
                          <span className="uppercase font-mono">{doc.kind.replace(/_/g, " ")}</span>
                          <span>Open File ↗</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Categories & Description */}
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-navy-900">Target Categories:</p>
                  <p className="text-navy-600 font-medium">{selectedApp.categories.join(", ") || "None"}</p>
                  {selectedApp.monthlyVolumeEst && (
                    <p className="text-[11px] text-navy-500">Est. Monthly Volume: {selectedApp.monthlyVolumeEst} units</p>
                  )}
                </div>

                {selectedApp.returnPolicyNote && (
                  <div className="text-xs space-y-1">
                    <p className="font-semibold text-navy-900">Seller SLA Commitment:</p>
                    <p className="text-navy-600 bg-white p-2 rounded border border-line text-[11px]">{selectedApp.returnPolicyNote}</p>
                  </div>
                )}

                {selectedApp.businessDescription && (
                  <div className="text-xs space-y-1">
                    <p className="font-semibold text-navy-900">Business Description:</p>
                    <p className="text-navy-600 bg-white p-2 rounded border border-line text-[11px]">{selectedApp.businessDescription}</p>
                  </div>
                )}

                {/* Admin Internal Notes Editor (STRICTLY HIDDEN FROM RESELLER STATUS) */}
                <div className="pt-2 border-t border-line space-y-1">
                  <label className="block text-xs font-semibold text-navy-900">
                    Internal Admin Notes <span className="text-[10px] text-amber-600 font-normal">(Private to Cartygo admins)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Enter private review notes, document verification checks..."
                    className="w-full rounded-card border border-line bg-white p-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>

                {/* Decision Reason Input for Rejection / Info Request */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-navy-900">
                    Decision Reason / Info Request Prompt <span className="text-[10px] text-navy-600 font-normal">(User-Visible if rejected/info requested)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Reason shown to reseller if rejecting or requesting information..."
                    className="w-full rounded-card border border-line bg-white p-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>

                {/* Status Decision Buttons */}
                <div className="pt-3 border-t border-line space-y-2">
                  <Button
                    variant="primary"
                    loading={decisionLoading}
                    onClick={() => handleDecision("APPROVED")}
                    className="w-full bg-success text-white hover:bg-success/90 font-bold text-xs py-2"
                  >
                    ✓ Approve Reseller Account
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      loading={decisionLoading}
                      onClick={() => handleDecision("INFO_REQUESTED")}
                      className="text-xs bg-amber-400/20 text-amber-700 hover:bg-amber-400/30"
                    >
                      Request Info
                    </Button>

                    <Button
                      variant="destructive"
                      loading={decisionLoading}
                      onClick={() => handleDecision("REJECTED")}
                      className="text-xs"
                    >
                      ✕ Reject
                    </Button>
                  </div>

                  {/* Delete Application Form */}
                  <div className="pt-2 border-t border-line">
                    {confirmDeleteId === selectedApp.id ? (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="destructive"
                          loading={deletingId === selectedApp.id}
                          onClick={() => handleDeleteSingle(selectedApp.id)}
                          className="flex-1 text-xs"
                        >
                          Confirm Delete
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={deletingId === selectedApp.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="tertiary"
                        disabled={decisionLoading}
                        onClick={() => setConfirmDeleteId(selectedApp.id)}
                        className="w-full text-xs text-danger hover:bg-danger/10"
                      >
                        Delete Application Form
                      </Button>
                    )}
                  </div>
                </div>

                {/* Status History Audit Trail */}
                {selectedApp.profile.statusLog.length > 0 && (
                  <div className="pt-3 border-t border-line">
                    <p className="text-[11px] font-semibold text-navy-900 mb-2">Status Audit History</p>
                    <div className="space-y-1.5 text-[10px]">
                      {selectedApp.profile.statusLog.map((log) => (
                        <div key={log.id} className="flex items-center justify-between text-navy-600 bg-navy-50/50 p-1.5 rounded">
                          <span>{log.fromStatus ?? "NONE"} → <strong>{log.toStatus}</strong></span>
                          <span className="font-mono text-navy-400">{new Date(log.createdAt).toLocaleTimeString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Approved Sellers Directory & Pickup PINs */}
      <Card className="mt-8">
        <CardHeader className="border-b border-line pb-3">
          <CardTitle className="text-lg">Approved Sellers &amp; Pickup PINs ({approvedSellers.length})</CardTitle>
          <CardDescription>
            All active seller profiles (including direct &amp; official accounts without onboarding forms). Standard ₹99 shipping applies until a pickup PIN is set.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-line">
          {approvedSellers.length === 0 ? (
            <p className="p-6 text-center text-xs text-navy-500">No approved sellers found.</p>
          ) : (
            approvedSellers.map((seller) => (
              <div
                key={seller.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink text-sm">
                      {seller.storeName || seller.legalName}
                    </span>
                    <StatusBadge status="APPROVED" />
                    <span className="rounded bg-navy-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-navy-800">
                      {seller.productsCount} {seller.productsCount === 1 ? "product" : "products"}
                    </span>
                    <span className="rounded bg-navy-50 px-2 py-0.5 font-mono text-[10px] text-navy-600 border border-line">
                      {seller.fulfillmentMode}
                    </span>
                  </div>
                  <p className="text-navy-600">
                    Legal: {seller.legalName} • Contact: {seller.contactPerson} ({seller.contactEmail})
                    {seller.contactPhone ? ` • ${seller.contactPhone}` : ""}
                  </p>
                  {seller.pickupAddressLine1 && (
                    <p className="text-[11px] text-navy-500">
                      Address: {seller.pickupAddressLine1}, {seller.pickupCity}, {seller.pickupState}
                    </p>
                  )}
                </div>

                <div className="w-full lg:w-96 shrink-0">
                  <PickupPin
                    compact
                    initial={seller.pickupPincode}
                    title={`Pickup PIN (${seller.storeName || seller.legalName})`}
                    description={seller.pickupPincode
                      ? `Active dispatch PIN: ${seller.pickupPincode}`
                      : "No pickup PIN saved. Standard ₹99 applies."}
                    action={(pin) => saveResellerPickupPinForAdmin(seller.id, pin)}
                    onSaved={() => loadQueue()}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </main>
  );
}
