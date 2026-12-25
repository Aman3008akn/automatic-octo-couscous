"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Printer, ShoppingBag, XCircle } from "lucide-react";
import { addToCart } from "@/server/cart";
import { cancelOrder } from "@/server/orders";
import { Button } from "@/components/ui/button";
import { notifyCartUpdated } from "@/lib/cart-events";
import {
  formatRemainingDuration,
  getCancellationStatus,
} from "./order-utils";

export function CopyOrderNumberButton({ orderNumber }: { orderNumber: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copy order number"
      className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-0.5 font-mono text-xs font-semibold text-ink hover:border-navy-300 hover:bg-navy-50/50 transition-colors"
    >
      <span>#{orderNumber}</span>
      {copied ? (
        <Check className="h-3 w-3 text-success" />
      ) : (
        <Copy className="h-3 w-3 text-navy-400" />
      )}
    </button>
  );
}

export function BuyAgainButton({
  variantId,
  className = "",
}: {
  variantId: string;
  className?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleBuyAgain() {
    setAdding(true);
    setError(null);
    try {
      const res = await addToCart(variantId, 1);
      if (!res.ok) {
        setError(res.error);
      } else {
        setAdded(true);
        notifyCartUpdated(res.cartCount);
        setTimeout(() => setAdded(false), 2200);
      }
    } catch (err: any) {
      setError(err?.message || "Could not add item");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleBuyAgain}
        disabled={adding}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
          added
            ? "border-success/30 bg-success/10 text-success"
            : "border-line bg-white text-ink hover:border-navy-400 hover:bg-navy-50/60"
        } ${className}`}
      >
        {added ? (
          <>
            <Check className="h-3.5 w-3.5" />
            <span>Added to Cart</span>
          </>
        ) : (
          <>
            <ShoppingBag className="h-3.5 w-3.5 text-amber-600" />
            <span>{adding ? "Adding..." : "Buy Again"}</span>
          </>
        )}
      </button>
      {error && <span className="text-[11px] font-medium text-danger">{error}</span>}
    </div>
  );
}

export function OrderHeaderActions({
  orderId,
  orderNumber,
  status,
  createdAt,
  onCancelled,
}: {
  orderId: string;
  orderNumber: string;
  status: string;
  createdAt: string | Date;
  onCancelled?: () => void;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancelStatus = getCancellationStatus(status, createdAt);
  const canCancel = cancelStatus.allowed;

  async function handleConfirmCancel() {
    setCancelling(true);
    setError(null);
    try {
      const res = await cancelOrder(orderId);
      if (!res.ok) {
        setError(res.error || "Unable to cancel order.");
      } else {
        setConfirming(false);
        if (onCancelled) onCancelled();
        router.refresh();
      }
    } catch (err: any) {
      setError(err?.message || "Unable to cancel order.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="flex flex-col items-start sm:items-end gap-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <CopyOrderNumberButton orderNumber={orderNumber} />

        <Button
          type="button"
          variant="secondary"
          onClick={() => window.print()}
          className="h-8 gap-1.5 px-3 text-xs"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Receipt</span>
        </Button>

        {canCancel && !confirming && (
          <Button
            type="button"
            variant="tertiary"
            onClick={() => setConfirming(true)}
            className="h-8 gap-1.5 border border-danger/25 px-3 text-xs text-danger hover:bg-danger/10 hover:text-danger"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>
              Cancel ({formatRemainingDuration(cancelStatus.remainingMs)} left)
            </span>
          </Button>
        )}

        {!canCancel && cancelStatus.expired && (
          <span className="rounded-lg border border-line bg-navy-50 px-2.5 py-1 text-[11px] font-medium text-navy-600">
            Cancel locked (1h window passed)
          </span>
        )}
      </div>

      {confirming && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-xs">
          <span className="font-semibold text-danger">Cancel this order?</span>
          <Button
            type="button"
            variant="destructive"
            loading={cancelling}
            onClick={handleConfirmCancel}
            className="h-7 px-2.5 text-xs"
          >
            Yes, Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={cancelling}
            onClick={() => setConfirming(false)}
            className="h-7 px-2.5 text-xs"
          >
            Keep Order
          </Button>
        </div>
      )}

      {error && <p className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}
