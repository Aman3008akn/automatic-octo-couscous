"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  Mail,
  MessageSquarePlus,
  Package,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { useSession } from "@/lib/supabase/hooks";
import {
  CUSTOMER_CARE_CONTACT,
  ORDER_CANCEL_WINDOW_HOURS,
  ORDER_DELIVERY_DAYS,
  ORDER_RETURN_WINDOW_HOURS,
} from "@/lib/order-policies";
import {
  createSupportTicket,
  getMySupportTickets,
  type CreateSupportInput,
} from "@/server/support";
import { LiveStatusBadge, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type SupportTicketItem = Awaited<ReturnType<typeof getMySupportTickets>>[number];
type CategoryValue = CreateSupportInput["category"];

const CATEGORY_OPTIONS: Array<{ value: CategoryValue; label: string }> = [
  { value: "DELIVERY_DELAY", label: "Delivery Delay (Notify Cartygo)" },
  { value: "QUALITY_ISSUE", label: "Product Quality Issue" },
  { value: "RETURN_REPLACEMENT", label: "72-Hour Return / Replacement Help" },
  { value: "ORDER_CANCELLATION", label: "Order Cancellation Query" },
  { value: "PAYMENT_ISSUE", label: "Payment / Refund Issue" },
  { value: "GENERAL", label: "General Customer Care" },
];

const TICKET_STATUS_STYLE: Record<string, string> = {
  OPEN: "bg-amber-400/20 text-amber-700 border-amber-400/30",
  IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
  RESOLVED: "bg-success/15 text-success border-success/25",
};

export default function CustomerCarePage() {
  const { data: session } = useSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [category, setCategory] = useState<CategoryValue>("GENERAL");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<string | null>(null);

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramOrder = params.get("order");
    const paramCategory = params.get("category") as CategoryValue | null;
    if (paramOrder) setOrderNumber(paramOrder);
    if (
      paramCategory &&
      CATEGORY_OPTIONS.some((opt) => opt.value === paramCategory)
    ) {
      setCategory(paramCategory);
      if (paramCategory === "DELIVERY_DELAY" && paramOrder) {
        setSubject(`Delivery delay notification for Order #${paramOrder}`);
      }
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      setName((prev) => prev || session.user.name || "");
      if (session.user.email && !/\.(local|admin)$/i.test(session.user.email)) {
        setEmail((prev) => prev || session.user.email || "");
      }
      setLoadingTickets(true);
      getMySupportTickets()
        .then(setTickets)
        .finally(() => setLoadingTickets(false));
    }
  }, [session?.user]);

  useRealtimeRefresh(
    ["support"],
    () => {
      if (!session?.user) return;
      getMySupportTickets().then(setTickets).catch(() => {});
    },
    { enabled: Boolean(session?.user) }
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setCreatedTicket(null);

    try {
      const res = await createSupportTicket({
        name,
        email,
        phone: phone || undefined,
        orderNumber: orderNumber || undefined,
        category,
        subject,
        message,
      });

      if (!res.ok) {
        setSubmitError(res.error);
      } else {
        setCreatedTicket(res.ticketNumber);
        setSubject("");
        setMessage("");
        if (session?.user) {
          const updated = await getMySupportTickets();
          setTickets(updated);
        }
      }
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to submit Customer Care request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-navy-900 text-white p-6 sm:p-8 shadow-lg border border-navy-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 border border-amber-400/25">
                <Headphones className="h-3.5 w-3.5" />
                <span>Cartygo Customer Care</span>
              </span>
              <LiveStatusBadge />
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-white">
              Help Desk &amp; Delivery Support
            </h1>
            <p className="text-sm text-navy-200 leading-relaxed">
              Facing a delivery delay, quality concern, cancellation query, or need a 72-hour replacement or return? Connect with our Customer Care desk directly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 shrink-0 text-xs">
            {CUSTOMER_CARE_CONTACT.phones.map((ph) => (
              <a
                key={ph}
                href={`tel:${ph.replace(/\s+/g, "")}`}
                className="flex items-center justify-between gap-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2.5 transition-colors"
              >
                <span className="flex items-center gap-2 font-mono font-semibold text-amber-300">
                  <PhoneCall className="h-4 w-4" />
                  <span>{ph}</span>
                </span>
                <span className="text-[11px] text-white/80">Call</span>
              </a>
            ))}
            <a
              href={`mailto:${CUSTOMER_CARE_CONTACT.email}`}
              className="flex items-center justify-between gap-3 rounded-xl bg-amber-500 text-navy-900 font-bold px-4 py-2.5 hover:bg-amber-400 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Mail className="h-4 w-4" />
                <span>{CUSTOMER_CARE_CONTACT.email}</span>
              </span>
              <span className="text-[11px]">Email Desk</span>
            </a>
          </div>
        </div>
      </section>

      {/* Policy Commitments Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-amber-600 font-bold text-xs">
            <Truck className="h-4 w-4" />
            <span>{ORDER_DELIVERY_DAYS}-Day Delivery</span>
          </div>
          <p className="text-xs text-navy-600 leading-relaxed">
            Every order is committed to arrive at your doorstep within {ORDER_DELIVERY_DAYS} days.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-success font-bold text-xs">
            <ShieldCheck className="h-4 w-4" />
            <span>Quality Check First</span>
          </div>
          <p className="text-xs text-navy-600 leading-relaxed">
            Products undergo mandatory quality inspection before dispatch &amp; delivery.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-navy-900 font-bold text-xs">
            <Clock className="h-4 w-4" />
            <span>{ORDER_CANCEL_WINDOW_HOURS}-Hour Cancellation</span>
          </div>
          <p className="text-xs text-navy-600 leading-relaxed">
            Orders can be cancelled within {ORDER_CANCEL_WINDOW_HOURS} hour of placement; locked afterwards.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-navy-900 font-bold text-xs">
            <RefreshCw className="h-4 w-4" />
            <span>{ORDER_RETURN_WINDOW_HOURS}-Hour Return/Replace</span>
          </div>
          <p className="text-xs text-navy-600 leading-relaxed">
            Return or replacement requests are eligible within {ORDER_RETURN_WINDOW_HOURS} hours of delivery.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-danger font-bold text-xs">
            <AlertTriangle className="h-4 w-4" />
            <span>Notify on Delay</span>
          </div>
          <p className="text-xs text-navy-600 leading-relaxed">
            If delivery takes longer than expected, notify us immediately below or in{" "}
            <Link href="/orders" className="underline font-semibold text-ink">
              My Orders
            </Link>
            .
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
        {/* Ticket Submission Form */}
        <Card className="lg:col-span-3">
          <CardHeader className="border-b border-line pb-4">
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquarePlus className="h-5 w-5 text-amber-600" />
              <span>Report a Problem / Notify Delivery Delay</span>
            </CardTitle>
            <CardDescription>
              Customer Care desk hours: {CUSTOMER_CARE_CONTACT.hours}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            {createdTicket && (
              <div className="mb-5 rounded-xl border border-success/30 bg-success/10 p-4 text-xs text-success flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm">
                    Request Logged — Ticket #{createdTicket}
                  </p>
                  <p className="mt-1 text-navy-700">
                    Our Customer Care team has been notified and will respond promptly.
                  </p>
                </div>
              </div>
            )}

            {submitError && (
              <div className="mb-5 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs font-semibold text-danger">
                ⚠️ {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Issue Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CategoryValue)}
                    className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Order Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    placeholder="e.g. CTG-2026-12345"
                    className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs font-mono text-ink outline-none focus:border-navy-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs font-mono text-ink outline-none focus:border-navy-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of the issue"
                  className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Problem Details *
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Explain the issue or delivery delay details so our team can help quickly..."
                  className="w-full rounded-card border border-line bg-white px-3 py-2 text-xs text-ink outline-none focus:border-navy-400"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                className="w-full sm:w-auto px-6 py-2.5 text-xs font-bold"
              >
                Submit to Customer Care →
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* User's Tickets Sidebar */}
        <Card className="lg:col-span-2">
          <CardHeader className="border-b border-line pb-4">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Package className="h-5 w-5 text-navy-600" />
              <span>My Support Tickets</span>
            </CardTitle>
            <CardDescription>
              Delivery delay alerts and Customer Care requests on your account
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {!session?.user ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-xs text-navy-600">
                  Sign in to track your support tickets and view Customer Care responses.
                </p>
                <Link href="/login?callbackUrl=/support">
                  <Button variant="secondary" className="text-xs">
                    Sign In
                  </Button>
                </Link>
              </div>
            ) : loadingTickets ? (
              <p className="py-6 text-center text-xs text-navy-500 animate-pulse">
                Loading your tickets...
              </p>
            ) : tickets.length === 0 ? (
              <p className="py-6 text-center text-xs text-navy-500">
                No support tickets or delivery delay alerts raised yet.
              </p>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-line bg-paper/60 p-3.5 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-ink">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          TICKET_STATUS_STYLE[t.status] ??
                          "bg-navy-50 text-navy-600 border-line"
                        }`}
                      >
                        {t.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="font-semibold text-ink">{t.subject}</p>
                    {t.orderNumber && (
                      <p className="text-[11px] font-mono text-navy-600">
                        Order:{" "}
                        <Link
                          href={`/orders/${t.orderNumber}`}
                          className="underline font-semibold text-amber-700"
                        >
                          #{t.orderNumber}
                        </Link>
                      </p>
                    )}
                    <p className="text-[11px] text-navy-600 leading-relaxed">
                      {t.message}
                    </p>
                    {t.adminReply && (
                      <div className="mt-2 rounded-lg border border-success/25 bg-success/10 p-2.5 text-[11px] text-ink">
                        <strong className="text-success">Customer Care Reply:</strong>{" "}
                        {t.adminReply}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
