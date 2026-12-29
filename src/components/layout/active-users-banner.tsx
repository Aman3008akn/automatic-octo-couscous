"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TrendingUp, X, ArrowRight, Store } from "lucide-react";
import { useRealtime, useRealtimeRefresh } from "@/components/providers/realtime-provider";

interface LiveStats {
  activeProductsCount: number;
  totalOrdersCount: number;
  approvedSellersCount: number;
}

export function ActiveUsersBanner() {
  const { wsConnected, onlineUsersCount } = useRealtime();
  const [isVisible, setIsVisible] = useState(false);
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [messageIndex, setMessageIndex] = useState(0);

  const loadLiveStats = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/live-stats", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.ok && json.data) {
        setStats(json.data);
      }
    } catch {
      // Keep previous stats if offline.
    }
  }, []);

  useEffect(() => {
    const dismissed = sessionStorage.getItem("cartygo_hide_active_users_banner");
    if (!dismissed) {
      const showTimer = setTimeout(() => {
        setIsVisible(true);
      }, 400);
      return () => clearTimeout(showTimer);
    }
  }, []);

  useEffect(() => {
    if (isVisible) void loadLiveStats();
  }, [isVisible, loadLiveStats]);

  useRealtimeRefresh(["orders", "catalog", "resellers"], loadLiveStats, {
    enabled: isVisible,
  });

  const highlights = [
    {
      badge: wsConnected ? "LIVE WS" : "CONNECTING",
      headline: `${onlineUsersCount || 1} Active ${onlineUsersCount === 1 ? "Session" : "Sessions"} Connected Now`,
      detail: stats
        ? `${stats.activeProductsCount.toLocaleString("en-IN")} live products across ${stats.approvedSellersCount} verified sellers`
        : "Real-time WebSocket storefront feed",
      cta: "List Products",
    },
    {
      badge: "LIVE ORDERS",
      headline: stats
        ? `${stats.totalOrdersCount.toLocaleString("en-IN")} Verified Orders Tracked`
        : "Real-Time Order & Inventory Sync",
      detail: "Distance shipping ₹39–₹99 · Free from ₹999 · 0% Commission",
      cta: "Join as Seller",
    },
  ];

  useEffect(() => {
    if (!isVisible) return;
    const cycleTimer = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % highlights.length);
    }, 5500);
    return () => clearInterval(cycleTimer);
  }, [isVisible, highlights.length]);

  const handleDismiss = () => {
    setIsVisible(false);
    sessionStorage.setItem("cartygo_hide_active_users_banner", "true");
  };

  const currentHighlight = highlights[messageIndex] ?? highlights[0]!;

  return (
    <div
      className={`relative w-full overflow-hidden transition-all duration-700 ease-out z-50 ${
        isVisible ? "max-h-16 sm:max-h-20 opacity-100" : "max-h-0 opacity-0 pointer-events-none"
      }`}
    >
      <div className="relative bg-gradient-to-r from-[#060D1E] via-[#101F42] to-[#060D1E] text-white border-b border-amber-500/30 px-2.5 sm:px-6 py-1.5 sm:py-2 shadow-lg">
        <div className="absolute -left-10 -top-10 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute right-10 -bottom-10 w-40 h-40 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

        {/* DESKTOP VIEW */}
        <div className="hidden sm:flex mx-auto max-w-7xl items-center justify-between gap-4 relative">
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-500/40 rounded-full px-2.5 py-1 text-xs font-semibold text-emerald-300 shadow-inner">
              <span className="relative flex h-2 w-2">
                {wsConnected && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    wsConnected ? "bg-emerald-500" : "bg-amber-400"
                  }`}
                />
              </span>
              <span className="font-mono uppercase tracking-wider font-bold text-[10px]">
                {currentHighlight.badge}
              </span>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-sm font-extrabold text-amber-300 tracking-tight">
                {onlineUsersCount || 1}
              </span>
              <span className="text-xs text-navy-100 font-medium">
                Online Now
              </span>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center min-w-0 text-center px-4">
            <div className="flex items-center justify-center gap-2 text-xs leading-tight">
              <div className="flex items-center gap-1.5 font-bold text-white truncate max-w-full">
                <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{currentHighlight.headline}</span>
              </div>
              <span className="text-navy-400">•</span>
              <span className="text-xs text-amber-200/90 font-normal truncate">
                {currentHighlight.detail}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/reseller"
              className="group flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 font-bold text-xs px-3.5 py-1.5 rounded-full shadow-md hover:shadow-amber-500/20 transition-all transform hover:scale-[1.02] active:scale-[0.98] shrink-0"
            >
              <Store className="w-3 h-3 text-navy-950" />
              <span className="whitespace-nowrap">{currentHighlight.cta}</span>
              <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </Link>

            <button
              onClick={handleDismiss}
              aria-label="Dismiss active users banner"
              className="p-1 rounded-full text-navy-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MOBILE VIEW */}
        <div className="flex sm:hidden items-center justify-between gap-1.5 w-full relative">
          <div className="flex items-center gap-1.5 shrink-0 bg-emerald-950/90 border border-emerald-500/40 rounded-full px-2 py-0.5 shadow-sm">
            <span className="relative flex h-1.5 w-1.5">
              {wsConnected && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                  wsConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
            </span>
            <span className="font-mono text-[11px] font-black text-amber-300">
              {onlineUsersCount || 1}
            </span>
            <span className="text-[9px] text-emerald-300 font-bold uppercase tracking-wider">
              Live
            </span>
          </div>

          <div className="flex-1 min-w-0 text-center px-1">
            <p className="text-[11px] font-bold text-white truncate leading-none">
              {currentHighlight.headline}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Link
              href="/reseller"
              className="inline-flex items-center gap-1 bg-gradient-to-r from-amber-500 to-amber-600 text-navy-950 font-black text-[10px] px-2.5 py-1 rounded-full shadow active:scale-95 transition-transform"
            >
              <Store className="w-2.5 h-2.5" />
              <span>Sell</span>
              <ArrowRight className="w-2.5 h-2.5" />
            </Link>

            <button
              onClick={handleDismiss}
              aria-label="Dismiss active users banner"
              className="p-1 text-navy-200 hover:text-white rounded-full transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
