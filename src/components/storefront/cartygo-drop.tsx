"use client";

import { useRef } from "react";
import Link from "next/link";
import { ProductCard, ProductCardProps } from "./product-card";

interface CartygoDropProps {
  products: ProductCardProps[];
}

export function CartygoDrop({ products }: CartygoDropProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  function scroll(direction: "left" | "right") {
    if (!scrollContainerRef.current) return;
    const scrollAmount = 320;
    scrollContainerRef.current.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  if (!products || products.length === 0) {
    return null;
  }

  return (
    <section id="new-year-picks" className="relative scroll-mt-48 md:scroll-mt-40 border-t border-[#e9dfcc] pt-8">
      <div className="mb-5 flex items-end justify-between gap-2">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-[.18em] text-[#905b12] sm:text-xs">
            New Year picks
          </p>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0b1939] sm:text-3xl">
            The Cartygo Drop
          </h2>
        </div>
        <div className="flex items-center gap-3 pb-1">
          {/* Rail Navigation Buttons for Desktop Precision */}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scroll("left")}
              aria-label="Scroll left"
              className="h-8 w-8 rounded-lg border border-line bg-white hover:bg-navy-900 hover:text-white hover:border-navy-900 flex items-center justify-center text-navy-600 transition-colors shadow-sm"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scroll("right")}
              aria-label="Scroll right"
              className="h-8 w-8 rounded-lg border border-line bg-white hover:bg-navy-900 hover:text-white hover:border-navy-900 flex items-center justify-center text-navy-600 transition-colors shadow-sm"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          <Link
            href="/search?sort=newest#products"
            className="group flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#905b12] hover:underline sm:text-sm"
          >
            <span>View all</span>
            <span className="transition-transform duration-200 group-hover:translate-x-1">→</span>
          </Link>
        </div>
      </div>

      {/* Horizontally Scrolling Rail */}
      <div
        ref={scrollContainerRef}
        className="flex gap-4 sm:gap-6 overflow-x-auto pb-4 pt-1 px-0.5 no-scrollbar snap-x snap-mandatory"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {products.map((prod) => (
          <div
            key={prod.id}
            className="w-[240px] sm:w-[270px] lg:w-[290px] flex-shrink-0 snap-start"
          >
            <ProductCard {...prod} />
          </div>
        ))}
      </div>
    </section>
  );
}

export const CartigoDrop = CartygoDrop;
