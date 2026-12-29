"use client";

import { useState, useEffect } from "react";
import { Truck } from "lucide-react";
import { estimateDelivery } from "@/server/delivery-actions";
import type { DeliveryQuote } from "@/server/shipping";
import type { getCart } from "@/server/cart";

type Cart = Awaited<ReturnType<typeof getCart>>;
const key = "cartygo.deliveryPin";

export function lastDeliveryPin() {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function useDeliveryQuote(cart: Cart | null) {
  const [pin, setPin] = useState("");
  const [response, setResponse] = useState<{ id: string; quote?: DeliveryQuote }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setPin(lastDeliveryPin());
  }, []);

  function changePin(value: string) {
    const next = value.replace(/\D/g, "").slice(0, 6);
    setPin(next);
    try {
      if (/^[1-9]\d{5}$/.test(next)) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch {
      // Storage is optional. The current form still works in private browsing.
    }
  }

  const valid = /^[1-9]\d{5}$/.test(pin);
  const ids = [...new Set(cart?.items.filter(i => i.isAvailable && i.resellerProfileId).map(i => i.resellerProfileId))].sort().join(",");
  const initial = cart?.delivery;
  const id = [pin, ids, attempt].join(":");
  // When a seller lacks a pickup PIN the standard price applies for every destination.
  const fixed = initial?.status === "free" || (initial?.status === "standard" && !initial.pin);
  const needsQuote = !!cart && valid && !fixed && initial?.pin !== pin && ids.length > 0;
  const pending = needsQuote && response?.id !== id;
  const failed = needsQuote && response?.id === id && !response.quote;

  useEffect(() => {
    if (!needsQuote || !ids) return;
    let cancelled = false;
    estimateDelivery(pin, ids.split(","))
      .then(quote => { if (!cancelled) setResponse({ id, quote }); })
      .catch(() => { if (!cancelled) setResponse({ id }); });
    return () => { cancelled = true; };
  }, [needsQuote, id, ids, pin]);

  const quote = fixed || (initial?.pin === pin && valid) ? initial :
    needsQuote && response?.id === id ? response.quote : undefined;
  const quoted = !!quote && quote.status !== "waiting" && !pending && !failed;
  const totalCents = (cart?.subtotalCents ?? 0) + (cart?.taxCents ?? 0) + (quote?.shippingCents ?? 0);
  return { pin, changePin, valid, quote, pending, failed, quoted, totalCents, retry: () => setAttempt(n => n + 1) };
}

export function DeliveryPrice({ delivery }: { delivery: ReturnType<typeof useDeliveryQuote> }) {
  const { pin, quote, pending, failed, retry, valid } = delivery;
  const label = pending ? "Checking…" : failed ? "Unavailable" : quote?.status === "free" ? "FREE"
    : quote && quote.status !== "waiting" ? `₹${quote.shippingCents / 100}` : "₹39 – ₹99";
  return (
    <div aria-live="polite" className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium"><Truck size={15} /> Shipping</span>
        <span className={quote?.status === "free" ? "font-bold text-success" : "font-bold text-navy-900"}>{label}</span>
      </div>
      <p className="text-xs text-navy-600">
        {failed ? <button type="button" onClick={retry} className="underline">Try shipping estimate again</button>
          : pin.length === 6 && !valid ? "Enter a valid PIN starting with 1–9."
          : pending ? "Checking the delivery route…"
          : quote?.status === "distance" ? `Approx. ${quote.distanceKm} km between PIN areas · one charge per order`
          : quote?.status === "standard" ? "Standard rate applies when a PIN location is unavailable."
          : quote?.status === "free" ? "Delivery is included in your order."
          : "Enter your delivery PIN for the exact charge."}
      </p>
    </div>
  );
}
