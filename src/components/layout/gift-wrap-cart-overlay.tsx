"use client";

import { useEffect, useState } from "react";
import { CART_FLY_EVENT, CART_LANDED_EVENT } from "@/lib/cart-events";

type FlyingGift = {
  id: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  rotate: number;
  wrapped: boolean;
};

function findVisibleCartTarget(): DOMRect | null {
  const candidates = document.querySelectorAll<HTMLElement>('[data-cart-target="true"]');
  for (let i = 0; i < candidates.length; i++) {
    const rect = candidates[i]!.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return rect;
    }
  }
  return null;
}

export function GiftWrapCartOverlay() {
  const [gifts, setGifts] = useState<FlyingGift[]>([]);

  useEffect(() => {
    let nextId = 1;
    const activeFrames = new Set<number>();
    const activeTimers = new Set<ReturnType<typeof setTimeout>>();

    const handleFly = (event: Event) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const detail = (event as CustomEvent<{ startX?: number; startY?: number }>).detail;
      const startX = detail?.startX ?? window.innerWidth / 2;
      const startY = detail?.startY ?? window.innerHeight * 0.65;
      const id = nextId++;

      setGifts((prev) => [
        ...prev,
        { id, x: startX, y: startY, scale: 1.08, opacity: 1, rotate: -4, wrapped: false },
      ]);

      const wrapTimer = setTimeout(() => {
        activeTimers.delete(wrapTimer);
        setGifts((prev) => prev.map((g) => (g.id === id ? { ...g, wrapped: true } : g)));
      }, 80);
      activeTimers.add(wrapTimer);

      const flyTimer = setTimeout(() => {
        activeTimers.delete(flyTimer);
        const targetRect = findVisibleCartTarget();
        const endX = targetRect ? targetRect.left + targetRect.width / 2 : window.innerWidth - 70;
        const endY = targetRect ? targetRect.top + targetRect.height / 2 : 52;
        const duration = 660;
        const begin = performance.now();

        let raf: number;
        const step = (now: number) => {
          activeFrames.delete(raf);
          const t = Math.min(1, (now - begin) / duration);
          const ease = 1 - Math.pow(1 - t, 3);
          const arcLift = Math.sin(t * Math.PI) * 105;
          const x = startX + (endX - startX) * ease;
          const y = startY + (endY - startY) * ease - arcLift;
          const scale = 1.08 - 0.7 * ease;
          const opacity = t > 0.86 ? Math.max(0, (1 - t) / 0.14) : 1;
          const rotate = -4 + 20 * ease;

          if (t < 1) {
            setGifts((prev) =>
              prev.map((g) => (g.id === id ? { ...g, x, y, scale, opacity, rotate } : g))
            );
            raf = requestAnimationFrame(step);
            activeFrames.add(raf);
          } else {
            setGifts((prev) => prev.filter((g) => g.id !== id));
            window.dispatchEvent(new CustomEvent(CART_LANDED_EVENT));
          }
        };

        raf = requestAnimationFrame(step);
        activeFrames.add(raf);
      }, 420);
      activeTimers.add(flyTimer);
    };

    window.addEventListener(CART_FLY_EVENT, handleFly);
    return () => {
      window.removeEventListener(CART_FLY_EVENT, handleFly);
      activeFrames.forEach((raf) => cancelAnimationFrame(raf));
      activeTimers.forEach((t) => clearTimeout(t));
    };
  }, []);

  if (gifts.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden">
      {gifts.map((gift) => (
        <div
          key={gift.id}
          className="absolute"
          style={{
            left: `${gift.x}px`,
            top: `${gift.y}px`,
            transform: `translate(-50%, -50%) scale(${gift.scale}) rotate(${gift.rotate}deg)`,
            opacity: gift.opacity,
          }}
        >
          <div className={`cart-wrap-box ${gift.wrapped ? "is-wrapped" : ""}`}>
            <svg viewBox="0 0 72 72" className="h-16 w-16 drop-shadow-[0_14px_26px_rgba(5,13,29,0.42)]" fill="none">
              <defs>
                <linearGradient id="giftBoxBody" x1="12" y1="26" x2="60" y2="62" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#223964" />
                  <stop offset="1" stopColor="#07132e" />
                </linearGradient>
                <linearGradient id="giftRibbonLux" x1="0" y1="0" x2="1" y2="0">
                  <stop stopColor="#c1852a" />
                  <stop offset="0.45" stopColor="#ffdf93" />
                  <stop offset="1" stopColor="#c4872b" />
                </linearGradient>
              </defs>

              {/* Sparkle Stars Bursting on Bow Tie */}
              <g className="cart-wrap-sparkle">
                <path d="M12 18 L13.2 21.5 L16.7 22.7 L13.2 23.9 L12 27.4 L10.8 23.9 L7.3 22.7 L10.8 21.5 Z" fill="#E8C580" />
                <path d="M60 12 L61 14.5 L63.5 15.5 L61 16.5 L60 19 L59 16.5 L56.5 15.5 L59 14.5 Z" fill="#FFF8ED" />
              </g>

              {/* Luxury Keepsake Box & Lid Shadow */}
              <rect x="12" y="28" width="48" height="34" rx="4.5" fill="url(#giftBoxBody)" stroke="#D9B467" strokeWidth="1.6" />
              <rect x="12" y="28" width="48" height="4" fill="#050D1D" fillOpacity="0.1" />
              <rect x="9" y="20" width="54" height="10" rx="3" fill="#1a2c52" stroke="#D9B467" strokeWidth="1.6" />

              {/* Metallic Gold Satin Ribbons */}
              <rect className="cart-ribbon-v" x="32" y="20" width="8" height="42" fill="url(#giftRibbonLux)" />
              <rect className="cart-ribbon-h" x="12" y="40" width="48" height="7" fill="url(#giftRibbonLux)" />

              {/* Sculpted Double-Loop Satin Bow with Gold Clasp */}
              <g className="cart-ribbon-bow">
                <path d="M36 20 C25 20 19 10 25 7 C30 5 35 12 36 20 Z" fill="url(#giftRibbonLux)" stroke="#E8C580" strokeWidth="0.9" />
                <path d="M36 20 C47 20 53 10 47 7 C42 5 37 12 36 20 Z" fill="url(#giftRibbonLux)" stroke="#E8C580" strokeWidth="0.9" />
                <circle cx="36" cy="19" r="3.4" fill="#E8C580" stroke="#9A6B1C" strokeWidth="0.8" />
              </g>
            </svg>
          </div>
        </div>
      ))}
    </div>
  );
}
