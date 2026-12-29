"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession, signOut } from "@/lib/supabase/hooks";
import { useEffect, useState, useRef } from "react";
import { accountNavigation } from "@/lib/account-navigation";
import { getHeaderSummary } from "@/server/cart";
import { getSearchSuggestions } from "@/server/search";
import { CART_UPDATED_EVENT, CART_LANDED_EVENT, subscribeCrossTabCart } from "@/lib/cart-events";
import { useRealtime, useRealtimeRefresh } from "@/components/providers/realtime-provider";
import { CartygoLogoIcon } from "@/components/ui/cartygo-logo";
import { ActiveUsersBanner } from "@/components/layout/active-users-banner";
import { storefrontCategories } from "@/lib/storefront-categories";
import { HeaderFairyLights } from "@/components/layout/christmas-effects";
import { MIDNIGHT_PLAY_EVENT } from "@/lib/midnight-ride-controller";
import { ENABLE_MIDNIGHT_RIDE } from "@/lib/seasonal-theme";
import { WelcomeOffer } from "@/components/storefront/welcome-offer";
import { SpinBanner } from "@/components/storefront/spin-banner";
import { ChevronDown, CirclePlay, Headphones, TreePine, MapPin, Menu, Package, Search, ShieldCheck, ShoppingCart, Snowflake, Store, Tag, UserRound } from "lucide-react";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status, refresh } = useSession();

  const [cartCount, setCartCount] = useState<number>(0);
  const [verifiedSellerId, setVerifiedSellerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [suggestions, setSuggestions] = useState<{ title: string; slug: string; categoryName: string }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const [cartPop, setCartPop] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const { wsConnected, onlineUsersCount } = useRealtime();

  useEffect(() => {
    let popTimer: ReturnType<typeof setTimeout> | null = null;
    const handleLanded = () => {
      setCartPop(true);
      if (popTimer) clearTimeout(popTimer);
      popTimer = setTimeout(() => setCartPop(false), 450);
    };
    window.addEventListener(CART_LANDED_EVENT, handleLanded);
    return () => {
      window.removeEventListener(CART_LANDED_EVENT, handleLanded);
      if (popTimer) clearTimeout(popTimer);
    };
  }, []);

  const showRide = ENABLE_MIDNIGHT_RIDE && (pathname === "/search" || pathname.startsWith("/products/"));
  const sessionUserId = session?.user?.id;

  useEffect(() => {
    if (!sessionUserId) {
      setCartCount(0);
      setVerifiedSellerId(null);
      return;
    }

    let cancelled = false;

    const refreshHeaderSummary = () => {
      getHeaderSummary()
        .then((res) => {
          if (cancelled) return;
          setCartCount(res.cartCount);
          setVerifiedSellerId(res.isResellerVerified ? sessionUserId : null);
        })
        .catch(() => {
          if (cancelled) return;
          setCartCount(0);
          setVerifiedSellerId(null);
        });
    };

    refreshHeaderSummary();

    const handleCartUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ cartCount?: number }>).detail;
      if (typeof detail?.cartCount === "number") {
        setCartCount(detail.cartCount);
      } else {
        refreshHeaderSummary();
      }
    };

    window.addEventListener(CART_UPDATED_EVENT, handleCartUpdated);
    const unsubscribeCrossTab = subscribeCrossTabCart((nextCount) => {
      if (typeof nextCount === "number") setCartCount(nextCount);
      else refreshHeaderSummary();
    });
    return () => {
      cancelled = true;
      window.removeEventListener(CART_UPDATED_EVENT, handleCartUpdated);
      unsubscribeCrossTab();
    };
  }, [sessionUserId, session?.user.role]);

  useRealtimeRefresh(
    ["orders", "resellers"],
    () => {
      if (!sessionUserId) return;
      getHeaderSummary()
        .then((res) => {
          setCartCount(res.cartCount);
          setVerifiedSellerId(res.isResellerVerified ? sessionUserId : null);
        })
        .catch(() => { });
    },
    { enabled: Boolean(sessionUserId), refreshOnFocus: false }
  );

  // Debounced autocomplete fetch on query change
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      getSearchSuggestions(trimmed).then((res) => {
        if (!cancelled) {
          setSuggestions(res);
          setShowSuggestions(true);
        }
      });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (!accountRef.current?.contains(e.target as Node)) setAccountMenuOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowSuggestions(false);
    if (searchQuery.trim()) {
      const cat = selectedCategory !== "all" ? `&categorySlug=${selectedCategory}` : "";
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}${cat}`);
    }
  }

  const { showAdminConsole, showSellerDashboard, sellerHref, sellerLabel } = accountNavigation(
    session?.user.role, !!sessionUserId && verifiedSellerId === sessionUserId
  );

  return (
    <header className="store-header sticky top-0 z-50 border-b border-[#e7dfcf] bg-[#fffdf8] text-[#123e33]">
      {pathname.startsWith("/reseller") && <ActiveUsersBanner />}
      <div className="store-announcement bg-[#073c32] text-[#fff9ed]">
        <div className="mx-auto flex h-8 max-w-[1360px] items-center justify-center px-3 text-[11px] font-medium sm:px-6 md:grid md:grid-cols-[1fr_auto_1fr] lg:h-9 lg:px-10 lg:text-xs">
          <span className="hidden items-center gap-2 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={14} className="text-[#f4cf86]" /> India (INR ₹)
            </span>
            {wsConnected && (
              <span
                title="Connected to live WebSocket feed"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {onlineUsersCount || 1} live
              </span>
            )}
          </span>
          <div className="relative flex items-center gap-2 sm:gap-3">
            <HeaderFairyLights />
            <Snowflake className="h-3.5 w-3.5 text-[#f4cf86]" aria-hidden="true" />
            <span>Free express shipping on orders over <strong className="text-[#ffdb8e]">₹999</strong></span>
            <Snowflake className="h-3.5 w-3.5 text-[#f4cf86]" aria-hidden="true" />
          </div>
          <div className="hidden items-center justify-end gap-3 md:flex">
            <Link href={sellerHref} className="hover:text-[#ffdb8e]">
              {sellerLabel}
            </Link>
            <span className="h-3 border-r border-white/35" />
            <Link href="/orders" className="hover:text-[#ffdb8e]">Track Order</Link>
            <span className="h-3 border-r border-white/35" />
            <Link href="/support" className="hover:text-[#ffdb8e]">Customer Care</Link>
          </div>
        </div>
      </div>
      <div className="border-b border-[#ede7db]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-6 md:flex-nowrap md:py-4 lg:gap-x-8 lg:px-10">
          <Link href="/" aria-label="Cartygo home" className="flex shrink-0 items-center gap-2">
            <span className="relative">
              <CartygoLogoIcon className="h-9 w-9 md:h-11 md:w-11" />
              <svg viewBox="0 0 44 28" className="absolute -left-[14%] -top-[23%] w-[86%] -rotate-[23deg]" aria-hidden="true">
                <path d="M9 22C15 10 17 5 9 11Q23 -10 39 22Z" fill="#cd2132" />
                <path d="M9 11Q19 0 17 11L13 19L7 7Z" fill="#ac1228" />
                <circle cx="7" cy="10" r="5.4" fill="#fff" stroke="#e5d8c8" />
                <path d="M10 19Q25 15 40 19Q44 22 40 26Q26 22 10 26Q6 23 10 19Z" fill="#fffcf6" stroke="#e5d8c8" />
              </svg>
            </span>
            <span className="flex flex-col items-center">
              <span className="font-display text-[20px] font-extrabold leading-none tracking-[.09em] lg:text-[27px]">CARTYGO</span>
              <span className="mt-1 flex items-center gap-1.5 text-[7px] font-bold uppercase tracking-[.25em] text-[#9a6825] lg:text-[8px]">
                <span className="h-px w-4 bg-current opacity-60" />
                Verified India
                <span className="h-px w-4 bg-current opacity-60" />
              </span>
            </span>
          </Link>

          <div ref={searchRef} className="relative order-last min-w-0 w-full md:order-none md:max-w-[640px] md:flex-1">
            <form onSubmit={handleSearchSubmit} role="search" className="text-[#123e33] flex items-center overflow-hidden rounded-full border border-[#d7d7ca] bg-white pl-1 pr-1 shadow-sm focus-within:border-[#175446] focus-within:ring-2 focus-within:ring-[#175446]/15">
              <select
                aria-label="Search category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="hidden cursor-pointer border-r border-[#dfdcd1] bg-transparent pl-4 pr-1 text-xs font-semibold outline-none lg:block"
              >
                <option value="all">All Categories</option>
                {storefrontCategories.map(([label, slug]) => <option key={slug} value={slug}>{label}</option>)}
              </select>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchQuery.length >= 2 && setShowSuggestions(true)}
                placeholder="Search gifts and products"
                aria-label="Search products"
                className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-ink outline-none placeholder:text-[#737a77] md:h-11 lg:px-5"
              />
              <button type="submit" aria-label="Search" className="grid h-8 w-8 place-items-center rounded-full bg-[#bb1e2d] text-white transition-colors hover:bg-[#9e1825] md:h-9 md:w-9">
                <Search size={18} strokeWidth={2.2} />
              </button>
            </form>

            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 rounded-card border border-line bg-white shadow-lg z-50 overflow-hidden divide-y divide-line">
                {suggestions.map((item) => (
                  <Link key={item.slug} href={`/products/${item.slug}`} onClick={() => setShowSuggestions(false)} className="flex items-center justify-between p-3 text-xs hover:bg-navy-50 transition-colors">
                    <span className="font-semibold text-ink">{item.title}</span>
                    <span className="font-mono text-[10px] bg-navy-50 text-navy-600 px-2 py-0.5 rounded">{item.categoryName}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div ref={accountRef} className="store-tools relative flex shrink-0 items-center gap-3 text-[13px] font-semibold sm:gap-5 xl:gap-6">
            {pathname === "/" && <SpinBanner />}
            {showRide && (
              <button
                type="button"
                aria-label="Midnight Ride"
                className="flex h-9 items-center gap-1.5 text-[#b71d2b] hover:text-[#8a1120]"
                onClick={() => window.dispatchEvent(new Event(MIDNIGHT_PLAY_EVENT))}
              >
                <CirclePlay size={21} />
                <span className="hidden xl:inline">Midnight Ride</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Account and orders"
              aria-expanded={accountMenuOpen}
              onClick={() => {
                if (!accountMenuOpen) refresh();
                setAccountMenuOpen(!accountMenuOpen);
              }}
              className="flex h-9 items-center gap-1.5 hover:text-[#b41d2c]"
            >
              <UserRound size={21} />
              <span className="hidden max-w-[95px] truncate lg:block">{session?.user?.name || "Account"}</span>
              <ChevronDown size={14} className="hidden lg:block" />
            </button>
            {accountMenuOpen && (
              <div className="absolute top-full right-0 mt-2 max-h-[calc(100dvh-7rem)] overflow-y-auto text-[#123e33] w-60 rounded-card border border-line bg-white p-2 shadow-xl z-50 text-xs divide-y divide-line">
                {pathname === "/" && <WelcomeOffer />}
                {!showSellerDashboard && status !== "loading" && (
                  <Link href={sellerHref} onClick={() => setAccountMenuOpen(false)} className="block px-3 py-2 md:hidden">
                    {sellerLabel}
                  </Link>
                )}
                {status === "loading" ? (
                  <p role="status" className="p-3 text-navy-600">Loading account…</p>
                ) : session ? (
                  <>
                    <div className="p-2">
                      <p className="font-bold text-ink">{session.user?.name}</p>
                      <p className="text-navy-400 font-mono text-[11px] break-all">{session.user?.email}</p>
                    </div>
                    <div className="py-1">
                      <Link href="/account" onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-navy-50 text-ink rounded">
                        <UserRound size={16} aria-hidden="true" /> My Account
                      </Link>
                      <Link href="/orders" onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-navy-50 text-ink rounded">
                        <Package size={16} aria-hidden="true" /> My Orders
                      </Link>
                      <Link href="/support" onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-navy-50 text-ink rounded">
                        <Headphones size={16} aria-hidden="true" /> Customer Care
                      </Link>
                      {showSellerDashboard && (
                        <Link href={sellerHref} onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-3 py-2.5 my-1 bg-amber-500/10 hover:bg-amber-500/20 text-navy-900 rounded font-bold border border-amber-500/30">
                          <Store size={16} aria-hidden="true" /> {sellerLabel}
                        </Link>
                      )}
                      {showAdminConsole && (
                        <Link href="/admin" onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-3 py-2.5 bg-navy-900 text-amber-400 hover:bg-navy-600 rounded font-bold my-1">
                          <ShieldCheck size={16} aria-hidden="true" /> Admin Console
                        </Link>
                      )}
                    </div>
                    <div className="pt-1">
                      <button onClick={() => signOut({ callbackUrl: "/" })} className="w-full text-left px-3 py-1.5 font-bold text-danger hover:bg-danger/10 rounded">Sign Out</button>
                    </div>
                  </>
                ) : (
                  <div className="p-2 space-y-2">
                    <Link href="/login" onClick={() => setAccountMenuOpen(false)} className="block w-full text-center rounded-card bg-navy-900 py-2 font-bold text-amber-400 hover:bg-navy-600 transition-colors">Sign In</Link>
                  </div>
                )}
              </div>
            )}


            <span className="hidden h-5 w-px bg-[#dcd8cb] sm:block" />
            <Link
              href="/cart"
              aria-label={`Cart, ${cartCount} items`}
              data-cart-target="true"
              className={`relative flex h-9 items-center gap-2 hover:text-[#b41d2c] transition-transform ${cartPop ? "scale-110" : ""}`}
            >
              <ShoppingCart size={21} />
              <span className="hidden lg:inline">Cart</span>
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#bb1e2d] px-1 text-[10px] font-bold text-white lg:static">
                  {cartCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </div>
      <nav aria-label="Shop categories" className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="mx-auto flex w-max min-w-full items-center justify-between gap-6 whitespace-nowrap px-3 text-xs font-medium sm:px-6 lg:gap-3.5 lg:min-w-0 lg:w-full lg:px-10 xl:max-w-[1360px] xl:text-[13px]">
          <Link href="/search#products" className="flex items-center gap-2 py-3 font-semibold hover:text-[#bb1e2d]">
            <Menu size={17} /> All Categories
          </Link>
          <span className="h-4 border-r border-[#ded9ce]" />
          <Link href="/#christmas-gifts" className="flex items-center gap-1.5 py-3 font-semibold text-[#bb1e2d] hover:underline">
            <TreePine size={17} /> Christmas Shop
          </Link>
          {storefrontCategories.map(([name, slug]) => (
            <Link
              key={slug}
              href={`/search?categorySlug=${slug}#products`}
              className="py-3 hover:text-[#bb1e2d]"
            >
              {name}
            </Link>
          ))}
          <Link href="/search?sort=price_asc#products" className="flex items-center gap-1.5 py-3 font-semibold hover:text-[#bb1e2d]">
            <Tag size={15} /> Today&apos;s Deals
          </Link>
        </div>
      </nav>
    </header>
  );
}
