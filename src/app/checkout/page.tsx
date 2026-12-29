"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/supabase/hooks";
import { createOrderFromCart } from "@/server/orders";
import { getCart } from "@/server/cart";
import { notifyCartUpdated, subscribeCrossTabCart } from "@/lib/cart-events";
import { useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { resolveCityAndStateFromPostOffices } from "@/lib/pincode";
import { DeliveryPrice, useDeliveryQuote, lastDeliveryPin } from "@/components/storefront/delivery-quote";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";

export default function CheckoutPage() {
  const router = useRouter();
  const { data: session } = useSession();

  const [checkingCart, setCheckingCart] = useState(true);
  const [cartSummary, setCartSummary] = useState<Awaited<ReturnType<typeof getCart>> | null>(null);
  const delivery = useDeliveryQuote(cartSummary);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [line1, setLine1] = useState("");
  const [area, setArea] = useState("");
  const [availableAreas, setAvailableAreas] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const postalCode = delivery.pin;
  const [phone, setPhone] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<"CARD" | "COD">("CARD");

  const [loading, setLoading] = useState(false);
  const [loadingPincode, setLoadingPincode] = useState(false);
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCart(lastDeliveryPin())
      .then((cart) => {
        if (!cart || cart.items.length === 0) {
          router.replace("/cart");
        } else {
          setCartSummary(cart);
          setCheckingCart(false);
        }
      })
      .catch((err) => {
        console.error("Failed to load cart for checkout:", err);
        router.replace("/cart");
      });
  }, [router]);

  const refreshCheckoutCartRef = useRef<() => void>(() => {});
  refreshCheckoutCartRef.current = () => {
    getCart(postalCode || lastDeliveryPin())
      .then((cart) => {
        if (!cart || cart.items.length === 0) {
          router.replace("/cart");
        } else {
          setCartSummary(cart);
        }
      })
      .catch(() => {});
  };

  useEffect(() => subscribeCrossTabCart(() => refreshCheckoutCartRef.current()), []);

  useRealtimeRefresh(["catalog", "resellers"], () => refreshCheckoutCartRef.current());

  const sessionEmail = session?.user?.email || "";
  const isDemoAccountEmail = /\.(admin|local|test|invalid|localhost)$/i.test(sessionEmail);
  const prefilledRef = useRef(false);

  useEffect(() => {
    if (session?.user && !prefilledRef.current) {
      prefilledRef.current = true;
      if (session.user.firstName) setFirstName((prev) => prev || session.user?.firstName || "");
      if (session.user.lastName) setLastName((prev) => prev || session.user?.lastName || "");
      if (session.user.email && !/\.(admin|local|test|invalid|localhost)$/i.test(session.user.email)) {
        setEmail((prev) => prev || session.user?.email || "");
      }
    }
  }, [session]);

  useEffect(() => {
    const val = postalCode;
    setPincodeHint(null);
    setAvailableAreas([]);
    setArea("");
    setCity("");
    setState("");

    if (!delivery.valid) {
      setLoadingPincode(false);
      return;
    }

    const controller = new AbortController();
    setLoadingPincode(true);

    async function detectAddress() {
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${val}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;

        const postOffices = data?.[0]?.Status === "Success" ? data[0].PostOffice : null;
        if (Array.isArray(postOffices) && postOffices.length > 0) {
          const resolved = resolveCityAndStateFromPostOffices(postOffices);
          if (resolved.city) setCity(resolved.city);
          if (resolved.state) setState(resolved.state);
          setAvailableAreas(resolved.areas);
          setArea(resolved.area);
          setPincodeHint(
            resolved.city && resolved.state
              ? `Detected: ${[resolved.area, resolved.city, resolved.state].filter(Boolean).join(", ")}`
              : null
          );
        } else {
          setAvailableAreas([]);
          setArea("");
          setPincodeHint("Pincode not found — please enter City & State manually.");
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Failed to fetch pincode details", err);
          setAvailableAreas([]);
          setArea("");
          setPincodeHint("Could not auto-detect pincode — please enter City & State manually.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingPincode(false);
        }
      }
    }
    void detectAddress();
    return () => controller.abort();
  }, [postalCode, delivery.valid]);

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!cartSummary || !delivery.valid || !delivery.quoted || loading) return;
    setError(null);
    setLoading(true);

    const customerName = `${firstName.trim()} ${lastName.trim()}`.trim();
    try {
      const res = await createOrderFromCart({
        customerName: customerName || undefined,
        email: email.trim(),
        line1,
        line2: area.trim(),
        city,
        state,
        postalCode,
        country: "IN",
        phone,
        paymentMethod,
        expectedTotalCents: delivery.totalCents,
        expectedSpinVariantId: cartSummary.spinVariantId,
      });

      if (!res.ok) {
        setError(res.error);
        if (res.code === "CART_CHANGED") setCartSummary(await getCart(postalCode));
      } else {
        notifyCartUpdated(0);
        router.push(`/orders?placed=${res.orderNumber}`);
      }
    } catch {
      setError("Could not confirm your order. Check your orders before retrying.");
    } finally {
      setLoading(false);
    }
  }

  if (checkingCart) {
    return (
      <main className="mx-auto flex min-h-[50vh] max-w-2xl items-center justify-center p-6">
        <p className="text-sm font-medium text-navy-600 animate-pulse">Verifying cart items & stock...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 font-sans">
      <div className="mb-8 border-b border-line pb-4 flex items-center justify-between">
        <h1 className="text-3xl font-display font-bold text-navy-900 flex items-center gap-3">
          <span>Checkout</span>
          <span className="text-sm font-medium bg-success/10 text-success px-2 py-0.5 rounded-full border border-success/20">Secure</span>
        </h1>
        <div className="flex gap-2">
          <span className="text-2xl opacity-50 grayscale hover:grayscale-0 transition-all">💳</span>
          <span className="text-2xl opacity-50 grayscale hover:grayscale-0 transition-all">🚚</span>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg bg-danger/10 border border-danger/20 p-4 text-sm font-medium text-danger flex items-center gap-2">
          <span className="text-lg">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handlePlaceOrder}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Shipping & Payment Forms */}
          <div className="lg:col-span-2 space-y-8">
            {/* Shipping Address */}
            <div className="bg-white rounded-xl shadow-sm border border-line overflow-hidden">
              <div className="bg-navy-50/50 border-b border-line p-4 px-6 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-900 text-white text-sm font-bold">1</span>
                <h2 className="text-lg font-bold text-navy-900">Delivery Address</h2>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">First Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rahul"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">Last Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sharma"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">Order Confirmation Email *</label>
                    <input
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors"
                    />
                    {isDemoAccountEmail && (
                      <p className="mt-1 text-xs text-amber-700 font-medium">
                        Signed in with demo account ({sessionEmail}). Enter a real email address here to receive order confirmation mail.
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">Street Address *</label>
                    <input
                      type="text"
                      required
                      placeholder="Flat / House No. / Building / Street"
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5 flex justify-between">
                      <span>Postal Code / Pincode *</span>
                      {loadingPincode && <span className="text-amber-500 animate-pulse text-[10px]">Detecting...</span>}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      placeholder="e.g. 110001"
                      value={postalCode}
                      aria-label="Delivery PIN code"
                      inputMode="numeric"
                      pattern="[1-9][0-9]{5}"
                      onChange={e => delivery.changePin(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors tracking-widest font-mono"
                    />
                    {pincodeHint && (
                      <p className={`mt-1 text-[11px] font-medium ${pincodeHint.startsWith("Detected:") ? "text-success" : "text-amber-700"}`}>
                        {pincodeHint}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors font-mono"
                    />
                  </div>

                  {availableAreas.length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">
                        Area / Locality (Detected from Pincode)
                      </label>
                      <select
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        className="w-full rounded-lg border border-line bg-gray-50/50 px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 focus:bg-white transition-colors"
                      >
                        {availableAreas.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">City / District *</label>
                    <input
                      type="text"
                      required
                      placeholder="City Name"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className={`w-full rounded-lg border border-line px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 transition-colors ${loadingPincode ? 'bg-amber-50/50 animate-pulse' : 'bg-gray-50/50 focus:bg-white'}`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-navy-600 mb-1.5">State / Province *</label>
                    <input
                      type="text"
                      required
                      placeholder="State Name"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className={`w-full rounded-lg border border-line px-4 py-3 text-sm text-ink outline-none focus:border-navy-400 transition-colors ${loadingPincode ? 'bg-amber-50/50 animate-pulse' : 'bg-gray-50/50 focus:bg-white'}`}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Payment Method Selection */}
            <div className="bg-white rounded-xl shadow-sm border border-line overflow-hidden">
              <div className="bg-navy-50/50 border-b border-line p-4 px-6 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-900 text-white text-sm font-bold">2</span>
                <h2 className="text-lg font-bold text-navy-900">Payment Options</h2>
              </div>

              <div className="p-6 space-y-4">
                <label className={`flex items-center justify-between rounded-xl border-2 p-4 cursor-pointer transition-all ${paymentMethod === 'CARD' ? 'border-navy-900 bg-navy-50/50 shadow-sm' : 'border-line hover:border-navy-300'}`}>
                  <div className="flex items-center gap-4">
                    <input
                      type="radio"
                      name="payment"
                      value="CARD"
                      checked={paymentMethod === "CARD"}
                      onChange={() => setPaymentMethod("CARD")}
                      className="w-5 h-5 accent-navy-900 cursor-pointer"
                    />
                    <div>
                      <p className="font-bold text-navy-900 text-base">Credit / Debit Card / UPI</p>
                      <p className="text-xs text-navy-600 mt-0.5 font-medium">Safe & Secure via Stripe Payment Gateway</p>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <span className="bg-white px-2 py-1 rounded shadow-sm border border-line text-[10px] font-bold text-navy-900">VISA</span>
                    <span className="bg-white px-2 py-1 rounded shadow-sm border border-line text-[10px] font-bold text-navy-900">UPI</span>
                  </div>
                </label>

                <label className={`flex items-center justify-between rounded-xl border-2 p-4 cursor-pointer transition-all ${paymentMethod === 'COD' ? 'border-navy-900 bg-navy-50/50 shadow-sm' : 'border-line hover:border-navy-300'}`}>
                  <div className="flex items-center gap-4">
                    <input
                      type="radio"
                      name="payment"
                      value="COD"
                      checked={paymentMethod === "COD"}
                      onChange={() => setPaymentMethod("COD")}
                      className="w-5 h-5 accent-navy-900 cursor-pointer"
                    />
                    <div>
                      <p className="font-bold text-navy-900 text-base">Cash on Delivery (COD)</p>
                      <p className="text-xs text-navy-600 mt-0.5 font-medium">Pay via Cash/UPI when your order arrives</p>
                    </div>
                  </div>
                  <span className="bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full text-[10px] font-bold">POPULAR</span>
                </label>
              </div>
            </div>
          </div>

          {/* Right Column: Order Confirmation */}
          <div>
            <div className="sticky top-24 bg-white rounded-xl shadow-lg border border-line overflow-hidden">
              <div className="bg-navy-900 p-5 border-b border-navy-800">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>🧾</span> Order Authorization
                </h2>
              </div>

              <div className="p-6 text-sm text-navy-600">
                {cartSummary && (
                  <div className="space-y-3 mb-6 pb-4 border-b border-line text-xs">
                    {cartSummary.spinVariantId && (
                      <p className="rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-900">
                        Lucky Spin applied · 1 item for ₹1, delivery and tax included.
                      </p>
                    )}
                    <div className="flex justify-between items-center text-navy-800">
                      <span>Items ({cartSummary.items.length})</span>
                      <span className="font-semibold">₹{(cartSummary.subtotalCents / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span>
                    </div>
                    <DeliveryPrice delivery={delivery} />
                    <div className="flex justify-between items-center text-navy-800">
                      <span>{cartSummary.taxLabel || "Estimated GST (18%)"}</span>
                      <span className="font-semibold">₹{(cartSummary.taxCents / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span>
                    </div>
                    <div className="pt-2 border-t border-dashed border-line flex justify-between items-center text-sm font-bold text-navy-900">
                      <span>{delivery.quoted ? "Order Total" : "Before shipping"}</span>
                      <span>₹{(delivery.totalCents / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span>
                    </div>
                  </div>
                )}

                <div className="rounded-lg bg-blue-50 border border-blue-100 p-4 space-y-2 mb-6">
                  <div className="flex items-start gap-2">
                    <span className="text-blue-600 text-lg">🛡️</span>
                    <div>
                      <p className="font-bold text-blue-900 text-[13px]">Cartygo Delivery &amp; Quality Promise</p>
                      <ul className="text-xs text-blue-900/85 mt-1.5 space-y-1 leading-relaxed list-disc pl-4">
                        <li>
                          Delivery within <strong>7 days</strong> (by{" "}
                          <span suppressHydrationWarning>
                            {new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                          )
                        </li>
                        <li>Mandatory <strong>Quality Check</strong> before delivery</li>
                        <li>Cancel allowed within <strong>1 hour</strong> of placing order</li>
                        <li><strong>72-hour</strong> replacement &amp; return after delivery</li>
                        <li>
                          Delay or any issue? Report in Orders or{" "}
                          <Link href="/support" className="font-bold underline">
                            Customer Care
                          </Link>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  loading={loading}
                  disabled={!delivery.valid || !delivery.quoted}
                  className="w-full py-6 bg-amber-500 text-navy-900 font-bold hover:bg-amber-400 hover:-translate-y-0.5 text-base shadow-[0_4px_14px_rgba(245,158,11,0.25)] transition-all rounded-xl"
                >
                  {delivery.pending ? "Checking shipping…" : !delivery.valid ? "Enter delivery PIN" : "Place Order Now →"}
                </Button>
                
                <p className="text-center text-[11px] text-navy-400 mt-4 font-medium px-4">
                  By placing your order, you agree to Cartygo's Terms of Service and Privacy Policy.
                </p>
              </div>
            </div>
          </div>
        </div>
      </form>
    </main>
  );
}
