"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CART_FLY_EVENT, CART_LANDED_EVENT } from "@/lib/cart-events";
import {
  FAIRY_TWINKLE_EVENT,
  MIDNIGHT_ACTIVE_EVENT,
} from "@/lib/midnight-ride-controller";
import { useSnowfall } from "./snowfall-preference";
import { MidnightRideGlobal } from "./midnight-ride-global";

type FlyingGift = {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  rotate: number;
  wrapped: boolean;
};

/** 3-tier depth-of-field snowfall: fine distant flakes, crisp mid flakes, soft bokeh motes. */
const SNOWFLAKES = Array.from({ length: 40 }, (_, i) => {
  const layer = i < 16 ? "far" : i < 32 ? "mid" : "near";
  const size =
    layer === "far"
      ? 2.2 + (i % 3) * 0.8
      : layer === "mid"
      ? 4.2 + (i % 4) * 1.1
      : 7.5 + (i % 3) * 2.5;
  const duration =
    layer === "far"
      ? 15 + (i % 6) * 2
      : layer === "mid"
      ? 10 + (i % 6) * 1.5
      : 8.5 + (i % 4) * 1.4;
  return {
    layer,
    left: `${(i * 31 + 11) % 100}%`,
    size,
    duration: `${duration}s`,
    delay: `${-((i * 1.9) % 16)}s`,
    drift: `${(i % 2 === 0 ? 1 : -1) * (layer === "near" ? 42 : layer === "mid" ? 24 : 12)}px`,
    opacity: layer === "far" ? 0.34 : layer === "mid" ? 0.62 : 0.42,
    isGold: layer === "near" && i % 3 === 0,
  };
});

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

/**
 * Couture-illustrated Peeking Santa Claus (left viewport edge):
 * dimensional velvet coat gradients, gold embroidery, layered beard shading,
 * wire-rimmed spectacles with specular glint, natural blinking & graceful wave.
 */
function PeekingSanta() {
  return (
    <div className="xmas-santa-peek" aria-hidden="true">
      <svg viewBox="0 0 132 140" className="h-full w-full overflow-visible" fill="none">
        <defs>
          <linearGradient id="luxSantaCoat" x1="10" y1="78" x2="90" y2="138" gradientUnits="userSpaceOnUse">
            <stop stopColor="#C4162C" />
            <stop offset="0.45" stopColor="#8F0E22" />
            <stop offset="1" stopColor="#4F0511" />
          </linearGradient>
          <linearGradient id="luxSantaHat" x1="20" y1="12" x2="88" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#D11932" />
            <stop offset="0.6" stopColor="#8F0E22" />
            <stop offset="1" stopColor="#580614" />
          </linearGradient>
          <radialGradient id="luxSantaSkin" cx="0.42" cy="0.38" r="0.65">
            <stop stopColor="#FFE1CB" />
            <stop offset="0.7" stopColor="#F5C0A0" />
            <stop offset="1" stopColor="#DF9C7B" />
          </radialGradient>
          <linearGradient id="luxBeardShade" x1="48" y1="68" x2="48" y2="118" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.68" stopColor="#F3EFE8" />
            <stop offset="1" stopColor="#D9D2C5" />
          </linearGradient>
          <linearGradient id="luxFur" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.7" stopColor="#F5F2EC" />
            <stop offset="1" stopColor="#DBD5C9" />
          </linearGradient>
          <linearGradient id="luxGold" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#FFF2C2" />
            <stop offset="0.5" stopColor="#E8C580" />
            <stop offset="1" stopColor="#A9792C" />
          </linearGradient>
          <radialGradient id="luxGlove" cx="0.35" cy="0.3" r="0.7">
            <stop stopColor="#4A342B" />
            <stop offset="1" stopColor="#1D120F" />
          </radialGradient>
          <filter id="luxSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="2" dy="4" stdDeviation="3.5" floodColor="#050D1D" floodOpacity="0.28" />
          </filter>
        </defs>

        <g filter="url(#luxSoftShadow)">
          {/* Waving Arm with Velvet Sleeve, Plush Fur Cuff & Shaded Leather Glove */}
          <g className="xmas-santa-wave-arm">
            <path
              d="M74 92 C92 86 104 72 110 53"
              stroke="url(#luxSantaCoat)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <path
              d="M80 88 C94 82 103 70 108 55"
              stroke="url(#luxGold)"
              strokeWidth="1.4"
              strokeDasharray="2 3"
              opacity="0.85"
            />
            {/* Plush Cuff */}
            <ellipse cx="111" cy="54" rx="10.5" ry="7.5" transform="rotate(18 111 54)" fill="url(#luxFur)" />
            {/* Leather Glove */}
            <path
              d="M105 49 C101 37 108 31 113 36 L116 42 C119 32 127 35 124 46 C122 54 113 58 105 53 Z"
              fill="url(#luxGlove)"
              stroke="#E8C580"
              strokeWidth="0.6"
              strokeOpacity="0.65"
            />
            <path d="M111 40 C112 43 112 46 111 48" stroke="#6E5245" strokeWidth="1" strokeLinecap="round" />
          </g>

          {/* Velvet Coat Torso */}
          <path d="M-8 138 C2 96 34 82 72 90 C90 95 96 115 98 138 Z" fill="url(#luxSantaCoat)" />
          {/* Embroidered Champagne-Gold Coat Trim */}
          <path d="M46 98 L46 138" stroke="url(#luxGold)" strokeWidth="3" />
          <path d="M42 100 L42 138 M50 100 L50 138" stroke="url(#luxGold)" strokeWidth="0.8" strokeDasharray="2 2.5" opacity="0.8" />
          <circle cx="46" cy="112" r="2.2" fill="url(#luxGold)" />
          <circle cx="46" cy="126" r="2.2" fill="url(#luxGold)" />
          {/* Plush Collar */}
          <path d="M14 91 C32 103 60 103 76 91" stroke="url(#luxFur)" strokeWidth="13" strokeLinecap="round" />

          {/* Sculpted Multi-Layered White Beard */}
          <path
            d="M16 72 C9 94 21 119 48 119 C75 119 88 94 80 72 C70 84 26 84 16 72 Z"
            fill="url(#luxBeardShade)"
          />
          {/* Subtle Beard Strand Highlights */}
          <path d="M27 83 C26 95 30 107 36 112" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
          <path d="M48 87 C48 98 48 109 48 115" stroke="#E8E2D7" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
          <path d="M68 83 C69 96 65 107 59 112" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.85" />

          {/* Warm Dimensional Face */}
          <ellipse cx="48" cy="66" rx="25" ry="22" fill="url(#luxSantaSkin)" />
          {/* Shadow Cast by Hat Brim */}
          <path d="M24 52 C38 58 58 58 72 52" stroke="#B66F52" strokeWidth="3.5" strokeLinecap="round" opacity="0.28" />

          {/* Warm Rosy Cheeks */}
          <ellipse cx="32" cy="70" rx="5.8" ry="3.4" fill="#E36D6D" fillOpacity="0.34" />
          <ellipse cx="64" cy="70" rx="5.8" ry="3.4" fill="#E36D6D" fillOpacity="0.34" />

          {/* Expressive Blinking Eyes */}
          <g className="xmas-santa-eye xmas-santa-eye-left">
            <ellipse cx="39" cy="61" rx="3" ry="3.6" fill="#1F2937" />
            <circle cx="38" cy="59.6" r="1.1" fill="#FFFFFF" />
            <circle cx="40" cy="62.2" r="0.5" fill="#FFFFFF" opacity="0.65" />
          </g>
          <g className="xmas-santa-eye xmas-santa-eye-right">
            <ellipse cx="57" cy="61" rx="3" ry="3.6" fill="#1F2937" />
            <circle cx="56" cy="59.6" r="1.1" fill="#FFFFFF" />
            <circle cx="58" cy="62.2" r="0.5" fill="#FFFFFF" opacity="0.65" />
          </g>

          {/* Soft White Eyebrows */}
          <path d="M32 54 Q39 51 45 54" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M51 54 Q57 51 64 54" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />

          {/* Gold Wire-Rimmed Glasses with Lens Glint */}
          <circle cx="39" cy="61" r="6.8" fill="#FFFFFF" fillOpacity="0.1" stroke="url(#luxGold)" strokeWidth="1.4" />
          <circle cx="57" cy="61" r="6.8" fill="#FFFFFF" fillOpacity="0.1" stroke="url(#luxGold)" strokeWidth="1.4" />
          <path d="M35 58 L38 56" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          <path d="M53 58 L56 56" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          <path d="M45.8 61 L50.2 61" stroke="url(#luxGold)" strokeWidth="1.4" />

          {/* Warm Highlighted Nose */}
          <ellipse cx="48" cy="68" rx="4.8" ry="3.8" fill="#EB8F7C" />
          <ellipse cx="46.6" cy="66.7" rx="1.6" ry="1" fill="#FFDCD2" opacity="0.7" />

          {/* Curled Mustache & Gentle Smile */}
          <path
            d="M28 76 C35 70 43 72 48 76 C53 72 61 70 68 76 C62 82 53 82 48 78 C43 82 34 82 28 76 Z"
            fill="url(#luxFur)"
          />
          <path d="M42 82.5 Q48 86.5 54 82.5" stroke="#8F0E22" strokeWidth="1.6" strokeLinecap="round" fill="none" />

          {/* Sculpted Velvet Santa Hat */}
          <g className="xmas-santa-hat">
            <path d="M18 49 C20 22 40 9 68 15 C78 17 85 27 87 40 C78 30 67 29 59 35 L18 49 Z" fill="url(#luxSantaHat)" />
            <path d="M26 44 C30 26 44 17 62 18 C46 21 36 31 32 45 Z" fill="#FFFFFF" opacity="0.12" />
            <path d="M18 46 H78" stroke="url(#luxGold)" strokeWidth="1.8" opacity="0.8" />
            <rect x="14" y="42" width="66" height="12.5" rx="6.25" fill="url(#luxFur)" />
            <circle cx="87" cy="40" r="8" fill="url(#luxFur)" />
            <circle cx="84.5" cy="37.5" r="2.2" fill="#FFFFFF" opacity="0.85" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/**
 * Sculpted Volumetric Christmas Tree (bottom-right corner):
 * 5 layered evergreen boughs, champagne-gold garland, glossy glass ornaments,
 * and continuously softly glowing warm volumetric lights.
 */
function GlowingCornerTree() {
  const baubles = [
    { cx: 43, cy: 36, r: 3.1, grad: "url(#ornGold)", cls: "xmas-bulb-a", glow: "#FDE68A" },
    { cx: 59, cy: 40, r: 2.9, grad: "url(#ornRuby)", cls: "xmas-bulb-b", glow: "#F87171" },
    { cx: 36, cy: 56, r: 3.2, grad: "url(#ornPearl)", cls: "xmas-bulb-c", glow: "#FFF8ED" },
    { cx: 53, cy: 59, r: 3.4, grad: "url(#ornGold)", cls: "xmas-bulb-b", glow: "#FDE68A" },
    { cx: 68, cy: 55, r: 3.0, grad: "url(#ornRuby)", cls: "xmas-bulb-a", glow: "#F87171" },
    { cx: 28, cy: 78, r: 3.3, grad: "url(#ornGold)", cls: "xmas-bulb-c", glow: "#FDE68A" },
    { cx: 47, cy: 82, r: 3.6, grad: "url(#ornRuby)", cls: "xmas-bulb-a", glow: "#F87171" },
    { cx: 67, cy: 79, r: 3.3, grad: "url(#ornPearl)", cls: "xmas-bulb-b", glow: "#FFF8ED" },
    { cx: 22, cy: 100, r: 3.5, grad: "url(#ornPearl)", cls: "xmas-bulb-a", glow: "#FFF8ED" },
    { cx: 41, cy: 102, r: 3.7, grad: "url(#ornGold)", cls: "xmas-bulb-c", glow: "#FDE68A" },
    { cx: 61, cy: 100, r: 3.5, grad: "url(#ornRuby)", cls: "xmas-bulb-b", glow: "#F87171" },
    { cx: 79, cy: 102, r: 3.4, grad: "url(#ornGold)", cls: "xmas-bulb-a", glow: "#FDE68A" },
  ];

  return (
    <div className="xmas-corner-tree hidden sm:block" aria-hidden="true">
      <svg viewBox="0 0 104 136" className="h-full w-full overflow-visible" fill="none">
        <defs>
          <linearGradient id="pineTier1" x1="52" y1="16" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop stopColor="#206B4C" />
            <stop offset="1" stopColor="#0C3827" />
          </linearGradient>
          <linearGradient id="pineTier2" x1="52" y1="36" x2="52" y2="82" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1B5D42" />
            <stop offset="1" stopColor="#0A3022" />
          </linearGradient>
          <linearGradient id="pineTier3" x1="52" y1="58" x2="52" y2="112" gradientUnits="userSpaceOnUse">
            <stop stopColor="#154D37" />
            <stop offset="1" stopColor="#072217" />
          </linearGradient>
          <radialGradient id="ornGold" cx="0.32" cy="0.28" r="0.72">
            <stop stopColor="#FFF8D6" />
            <stop offset="0.5" stopColor="#E8C580" />
            <stop offset="1" stopColor="#9A6B1C" />
          </radialGradient>
          <radialGradient id="ornRuby" cx="0.32" cy="0.28" r="0.72">
            <stop stopColor="#FF9CA8" />
            <stop offset="0.45" stopColor="#B11226" />
            <stop offset="1" stopColor="#5C0612" />
          </radialGradient>
          <radialGradient id="ornPearl" cx="0.32" cy="0.28" r="0.72">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.65" stopColor="#EFE7D8" />
            <stop offset="1" stopColor="#C9BEA9" />
          </radialGradient>
          <radialGradient id="starBloom" cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#FFF8ED" stopOpacity="0.9" />
            <stop offset="0.45" stopColor="#E8C580" stopOpacity="0.4" />
            <stop offset="1" stopColor="#E8C580" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ground Shadow & Wooden Pedestal */}
        <ellipse cx="52" cy="128" rx="34" ry="5" fill="#050D1D" fillOpacity="0.22" />
        <rect x="45" y="110" width="14" height="17" rx="2.5" fill="#4E2F1A" />
        <rect x="47" y="110" width="4" height="17" fill="#6E4428" opacity="0.55" />

        {/* Layered Evergreen Boughs */}
        <path d="M52 62 L8 112 Q52 120 96 112 Z" fill="url(#pineTier3)" />
        <path d="M52 38 L16 86 Q52 94 88 86 Z" fill="url(#pineTier2)" />
        <path d="M52 16 L26 56 Q52 62 78 56 Z" fill="url(#pineTier1)" />

        {/* Snow-Dusted Rim Highlights */}
        <path d="M29 53 Q52 60 75 53" stroke="#FAFAFA" strokeWidth="2.4" strokeLinecap="round" opacity="0.72" />
        <path d="M20 82 Q52 91 84 82" stroke="#FAFAFA" strokeWidth="2.6" strokeLinecap="round" opacity="0.68" />
        <path d="M12 109 Q52 117 92 109" stroke="#FAFAFA" strokeWidth="2.8" strokeLinecap="round" opacity="0.65" />

        {/* Delicate Champagne-Gold Garland Drapes */}
        <path d="M37 44 Q52 53 67 44" stroke="#E8C580" strokeWidth="1.2" opacity="0.82" />
        <path d="M29 68 Q52 80 75 68" stroke="#E8C580" strokeWidth="1.3" opacity="0.8" />
        <path d="M20 94 Q52 106 84 94" stroke="#E8C580" strokeWidth="1.4" opacity="0.78" />

        {/* Star Topper with Volumetric Golden Halo */}
        <g className="xmas-tree-bulb xmas-bulb-gold">
          <circle cx="52" cy="14" r="14" fill="url(#starBloom)" />
          <path
            d="M52 3 L55 10.6 L63 11.2 L56.8 16.4 L58.8 24 L52 19.6 L45.2 24 L47.2 16.4 L41 11.2 L49 10.6 Z"
            fill="url(#ornGold)"
          />
          <circle cx="52" cy="14" r="2.2" fill="#FFFFFF" />
        </g>

        {/* Glossy Glass Baubles with Soft Volumetric Light Blooms */}
        {baubles.map((b, idx) => (
          <g key={idx} className={`xmas-tree-bulb ${b.cls}`}>
            <circle cx={b.cx} cy={b.cy} r={b.r * 2.5} fill={b.glow} fillOpacity="0.24" />
            <circle cx={b.cx} cy={b.cy} r={b.r} fill={b.grad} />
            <circle cx={b.cx - b.r * 0.3} cy={b.cy - b.r * 0.3} r={b.r * 0.28} fill="#FFFFFF" opacity="0.85" />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Moonlit Luxury Sleigh + 3 Leaping Reindeer with Golden Scrollwork & Stardust Trail.
 */
function FlyingSantaSleigh() {
  return (
    <div className="xmas-flying-sleigh" aria-hidden="true">
      <img
        src="/images/christmas/sleigh-white-horses.png"
        alt=""
        className="h-auto w-56 sm:w-72 opacity-90 select-none"
        style={{
          filter: "drop-shadow(0 8px 18px rgba(232, 197, 128, 0.5))",
        }}
      />
    </div>
  );
}

/**
 * Couture Boutique Gift Wrapping & Curved Flight Animation on Add to Cart.
 */
function GiftWrapCartOverlay() {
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
        { id, startX, startY, x: startX, y: startY, scale: 1.08, opacity: 1, rotate: -4, wrapped: false },
      ]);

      const wrapTimer = setTimeout(() => {
        setGifts((prev) => prev.map((g) => (g.id === id ? { ...g, wrapped: true } : g)));
      }, 80);
      activeTimers.add(wrapTimer);

      const flyTimer = setTimeout(() => {
        const targetRect = findVisibleCartTarget();
        const endX = targetRect ? targetRect.left + targetRect.width / 2 : window.innerWidth - 70;
        const endY = targetRect ? targetRect.top + targetRect.height / 2 : 52;
        const duration = 660;
        const begin = performance.now();

        const step = (now: number) => {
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
            const raf = requestAnimationFrame(step);
            activeFrames.add(raf);
          } else {
            setGifts((prev) => prev.filter((g) => g.id !== id));
            window.dispatchEvent(new CustomEvent(CART_LANDED_EVENT));
          }
        };

        const raf = requestAnimationFrame(step);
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
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${gift.x}px`,
            top: `${gift.y}px`,
            transform: `translate(-50%, -50%) scale(${gift.scale}) rotate(${gift.rotate}deg)`,
            opacity: gift.opacity,
          }}
        >
          <div className={`xmas-wrap-box ${gift.wrapped ? "is-wrapped" : ""}`}>
            <svg viewBox="0 0 72 72" className="h-16 w-16 drop-shadow-[0_14px_26px_rgba(5,13,29,0.42)]" fill="none">
              <defs>
                <linearGradient id="giftBoxBody" x1="12" y1="26" x2="60" y2="62" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFFDF8" />
                  <stop offset="1" stopColor="#ECE3D0" />
                </linearGradient>
                <linearGradient id="giftRibbonLux" x1="0" y1="0" x2="1" y2="0">
                  <stop stopColor="#7C0A1B" />
                  <stop offset="0.45" stopColor="#C8182E" />
                  <stop offset="1" stopColor="#6D0816" />
                </linearGradient>
              </defs>

              {/* Sparkle Stars Bursting on Bow Tie */}
              <g className="xmas-wrap-sparkle">
                <path d="M12 18 L13.2 21.5 L16.7 22.7 L13.2 23.9 L12 27.4 L10.8 23.9 L7.3 22.7 L10.8 21.5 Z" fill="#E8C580" />
                <path d="M60 12 L61 14.5 L63.5 15.5 L61 16.5 L60 19 L59 16.5 L56.5 15.5 L59 14.5 Z" fill="#FFF8ED" />
              </g>

              {/* Luxury Keepsake Box & Lid Shadow */}
              <rect x="12" y="28" width="48" height="34" rx="4.5" fill="url(#giftBoxBody)" stroke="#D9B467" strokeWidth="1.6" />
              <rect x="12" y="28" width="48" height="4" fill="#050D1D" fillOpacity="0.1" />
              <rect x="9" y="20" width="54" height="10" rx="3" fill="#FFFFFF" stroke="#D9B467" strokeWidth="1.6" />

              {/* Metallic Crimson Satin Ribbons */}
              <rect className="xmas-ribbon-v" x="32" y="20" width="8" height="42" fill="url(#giftRibbonLux)" />
              <rect className="xmas-ribbon-h" x="12" y="40" width="48" height="7" fill="url(#giftRibbonLux)" />

              {/* Sculpted Double-Loop Satin Bow with Gold Clasp */}
              <g className="xmas-ribbon-bow">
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

/**
 * Jewel-Tone Brass Filament Fairy Lights draped cleanly along the header edge.
 */
export function HeaderFairyLights() {
  const [twinkle, setTwinkle] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onTwinkle = () => {
      setTwinkle(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setTwinkle(false), 1200);
    };
    window.addEventListener(FAIRY_TWINKLE_EVENT, onTwinkle);
    return () => {
      window.removeEventListener(FAIRY_TWINKLE_EVENT, onTwinkle);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 hidden xl:block ${twinkle ? "brightness-150" : ""}`}
    >
      {["right-[calc(100%+44px)]", "left-[calc(100%+44px)]"].map((position) => (
        <svg
          key={position}
          className={`absolute -top-2 h-6 w-[180px] ${position}`}
          viewBox="0 0 210 24"
          fill="none"
        >
          <path d="M0 0Q52.5 23 105 0Q157.5 23 210 0" stroke="#eec877" strokeOpacity=".45" />
          {Array.from({ length: 10 }, (_, i) => {
            const t = (i % 5 + 0.5) / 5;
            const x = 10.5 + i * 21;
            const y = 46 * t * (1 - t);
            return (
              <g key={i} className="xmas-fairy-bulb" style={{ animationDelay: `${-i * 0.7}s` }}>
                <path d={`M${x} ${y}v3`} stroke="#dab773" />
                <circle cx={x} cy={y + 4} r="2" fill="#ffdf8e" style={{ filter: "drop-shadow(0 0 3px #ffbe50)" }} />
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  );
}

/**
 * 8K Panoramic Winter Christmas Village Backdrop for the Footer skyline,
 * using our moonlit Alpine snow village panorama with flickering hearth glints & smoke wisps.
 */
export function ChristmasVillage({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative w-full overflow-hidden select-none ${
        compact ? "h-24" : "h-36 sm:h-44"
      }`}
    >
      {/* 8K Photorealistic Snow Cottages Panorama */}
      <img
        src="/images/christmas/midnight-village.jpg"
        alt=""
        loading="lazy"
        className="h-full w-full object-cover object-[center_84%]"
      />
      {/* Seamless top blend into navy-900 footer */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, #0F172A 0%, rgba(15,23,42,0.72) 28%, rgba(15,23,42,0.08) 72%, rgba(5,13,29,0.28) 100%)",
        }}
      />
      {/* Animated warm cottage hearth bokeh glints & drifting chimney smoke wisps */}
      {[
        { left: "14%", top: "58%", delay: "0s" },
        { left: "29%", top: "64%", delay: "0.9s" },
        { left: "48%", top: "62%", delay: "0.4s" },
        { left: "66%", top: "60%", delay: "1.3s" },
        { left: "84%", top: "56%", delay: "0.7s" },
      ].map((g, idx) => (
        <span
          key={idx}
          className="xmas-window absolute h-7 w-7 rounded-full blur-md"
          style={{
            left: g.left,
            top: g.top,
            animationDelay: g.delay,
            background: "radial-gradient(circle, rgba(253,230,138,0.65) 0%, rgba(232,197,128,0) 75%)",
          }}
        />
      ))}
      {[
        { left: "28%", top: "48%", delay: "0.3s" },
        { left: "51%", top: "44%", delay: "1.4s" },
        { left: "73%", top: "46%", delay: "2.2s" },
      ].map((s, idx) => (
        <span
          key={idx}
          className="xmas-smoke absolute h-3 w-3 rounded-full bg-white/40 blur-[2px]"
          style={{ left: s.left, top: s.top, animationDelay: s.delay }}
        />
      ))}
    </div>
  );
}

export function Snowfall({ global = false }: { global?: boolean }) {
  return (
    <div className={global ? "xmas-snow-global" : "xmas-snow-local"} aria-hidden="true">
      {SNOWFLAKES.map((flake, i) => (
        <span
          key={i}
          className={
            flake.layer === "near"
              ? flake.isGold
                ? "is-bokeh is-gold"
                : "is-bokeh"
              : flake.layer === "far"
              ? "is-far"
              : ""
          }
          style={
            {
              "--snow-left": flake.left,
              "--snow-delay": flake.delay,
              "--snow-duration": flake.duration,
              "--snow-size": `${flake.size}px`,
              "--snow-drift": flake.drift,
              "--snow-opacity": flake.opacity,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Global non-blocking luxury Christmas layer mounted once in RootLayout.
 */
export function ChristmasEffects() {
  const isHome = usePathname() === "/";
  const { snow } = useSnowfall();
  const [hideDaySanta, setHideDaySanta] = useState(false);

  useEffect(() => {
    const onMidnightState = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      setHideDaySanta(Boolean(detail?.active));
    };
    window.addEventListener(MIDNIGHT_ACTIVE_EVENT, onMidnightState);
    return () => window.removeEventListener(MIDNIGHT_ACTIVE_EVENT, onMidnightState);
  }, []);

  return (
    <>
      {!isHome && (
        <>
          {snow && <Snowfall global />}
          <div className={`transition-opacity duration-[590ms] ${hideDaySanta ? "opacity-0" : "opacity-100"}`}>
            <PeekingSanta />
            <FlyingSantaSleigh />
          </div>
          <GlowingCornerTree />
        </>
      )}

      {/* Boutique Gift Wrapping & Fly-to-Cart Overlay */}
      <GiftWrapCartOverlay />

      {/* Full-Page Background "A Midnight Ride" Experience */}
      <MidnightRideGlobal />
    </>
  );
}
