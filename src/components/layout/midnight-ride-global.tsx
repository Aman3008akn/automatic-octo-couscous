"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Pause, Play, RotateCcw, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { ENABLE_MIDNIGHT_RIDE, MIDNIGHT_TIMING } from "@/lib/seasonal-theme";
import { midnightRideAudio } from "@/lib/midnight-ride-audio";
import {
  FAIRY_TWINKLE_EVENT,
  MIDNIGHT_PLAY_EVENT,
  midnightRideController,
} from "@/lib/midnight-ride-controller";

type RidePhase = "day" | "chime" | "night-in" | "ride" | "greeting" | "fade-out";

const STOREFRONT_ALLOWED_PREFIXES = ["/", "/search", "/products"];
const GLOBAL_OWNER_ID = "cartygo-global-midnight-ride";

function isEligiblePath(pathname: string): boolean {
  if (pathname === "/") return true;
  return pathname.startsWith("/search") || pathname.startsWith("/products/");
}

type StardustParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  gold: boolean;
};

type SkyStar = {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
};

/**
 * 60 FPS Hardware Canvas Layer rendering:
 * - Shimmering night-sky micro-stars
 * - Drifting translucent moonlit mist
 * - Golden stardust particle wake trailing behind the sleigh runners & hooves
 */
function MidnightStardustCanvas({
  active,
  sleighPosRef,
  emitting,
}: {
  active: boolean;
  sleighPosRef: React.MutableRefObject<{ xPct: number; yPct: number }>;
  emitting: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const emittingRef = useRef(emitting);
  emittingRef.current = emitting;

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const stars: SkyStar[] = Array.from({ length: width < 640 ? 45 : 95 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.65,
      r: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 1.8,
    }));

    const dust: StardustParticle[] = [];
    let rafId = 0;
    let lastNow = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      ctx.clearRect(0, 0, width, height);

      // 1. Twinkling constellations
      const tSec = now * 0.001;
      for (const s of stars) {
        const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(tSec * s.speed + s.phase));
        ctx.fillStyle = `rgba(255, 248, 237, ${(twinkle * 0.65).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Spawn luminous stardust wake behind the galloping team
      if (emittingRef.current) {
        const pos = sleighPosRef.current;
        if (pos.xPct > -12 && pos.xPct < 108) {
          const originX = ((pos.xPct - 7) / 100) * width;
          const originY = ((pos.yPct + 2) / 100) * height;
          const spawnCount = width < 640 ? 2 : 5;
          for (let i = 0; i < spawnCount; i++) {
            dust.push({
              x: originX + (Math.random() - 0.5) * 44,
              y: originY + (Math.random() - 0.5) * 26,
              vx: -18 - Math.random() * 48,
              vy: 8 + (Math.random() - 0.5) * 24,
              size: 1.1 + Math.random() * 2.8,
              alpha: 0.75 + Math.random() * 0.25,
              decay: 0.45 + Math.random() * 0.45,
              gold: Math.random() > 0.28,
            });
          }
        }
      }

      // 3. Update & render stardust wake
      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i]!;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= p.decay * dt;
        if (p.alpha <= 0.02) {
          dust.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.gold ? "#E8C580" : "#FFF8ED";
        ctx.shadowColor = "#E8C580";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [active, sleighPosRef]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] h-full w-full"
    />
  );
}

/**
 * 8K Photorealistic Red-and-Gold Baroque Sleigh + Santa + Two Galloping White Horses.
 * Flies seamlessly behind storefront cards & in front of the full moon with organic stride motion.
 */
function PhotorealisticSleighRide({
  progress,
  visible,
  sleighPosRef,
}: {
  progress: number;
  visible: boolean;
  sleighPosRef: React.MutableRefObject<{ xPct: number; yPct: number }>;
}) {
  if (!visible) return null;

  const clamped = Math.max(0, Math.min(1, progress));
  const xPct = -18 + clamped * 136;
  const arcY = Math.sin(clamped * Math.PI);
  const yPct = 64 - arcY * 44; // enters behind low cards -> arcs across moon center sky (20vh) -> exits low right
  sleighPosRef.current = { xPct, yPct };

  const tilt = Math.cos(clamped * Math.PI) * -7.5 + Math.sin(clamped * Math.PI * 14) * 1.4;
  const gallopBob = Math.sin(clamped * Math.PI * 14) * 5.5;
  const opacity =
    clamped < 0.04 ? clamped / 0.04 : clamped > 0.93 ? (1 - clamped) / 0.07 : 1;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2] overflow-hidden"
    >
      <div
        className="absolute will-change-transform"
        style={{
          left: `${xPct}%`,
          top: `${yPct}%`,
          opacity,
          transform: `translate(-50%, -50%) translateY(${gallopBob}px) rotate(${tilt}deg)`,
        }}
      >
        {/* Soft warm lantern illumination halo & moonlit rim aura */}
        <div
          className="pointer-events-none absolute -inset-4 rounded-full opacity-55 blur-2xl"
          style={{
            background:
              "radial-gradient(circle at 28% 55%, rgba(253,230,138,0.45) 0%, rgba(232,197,128,0.16) 45%, rgba(5,13,29,0) 75%)",
          }}
        />
        <img
          src="/images/christmas/sleigh-white-horses.png"
          alt=""
          className="relative h-auto w-[310px] sm:w-[440px] lg:w-[540px] max-w-none select-none"
          style={{
            filter: "drop-shadow(0 16px 28px rgba(5, 13, 29, 0.72)) contrast(1.04) saturate(1.06)",
          }}
        />
      </div>
    </div>
  );
}

/**
 * Global 8K Website-Wide "A Midnight Ride" Experience.
 */
export function MidnightRideGlobal() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const dialog = useRef<HTMLDialogElement>(null);
  const eligible =
    ENABLE_MIDNIGHT_RIDE &&
    STOREFRONT_ALLOWED_PREFIXES.some((p) =>
      p === "/" ? pathname === "/" : pathname.startsWith(p)
    ) &&
    isEligiblePath(pathname);

  const rafRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const isAutoRunRef = useRef<boolean>(false);
  const visibleSinceRef = useRef<number | null>(null);
  const sleighPosRef = useRef<{ xPct: number; yPct: number }>({ xPct: -18, yPct: 64 });

  const [phase, setPhase] = useState<RidePhase>("day");
  const [rideProgress, setRideProgress] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isReducedMotion, setIsReducedMotion] = useState(false);
  const [stillNight, setStillNight] = useState(false);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const syncHtmlNightAttr = useCallback((nightActive: boolean) => {
    if (typeof document === "undefined" || isHome) return;
    document.documentElement.dataset.midnightNight = nightActive ? "true" : "false";
  }, [isHome]);

  const finishRide = useCallback(() => {
    stopLoop();
    midnightRideAudio.stopAll();
    setPhase("day");
    setStillNight(false);
    dialog.current?.close();
    setRideProgress(0);
    setIsPaused(false);
    elapsedRef.current = 0;
    syncHtmlNightAttr(false);
    midnightRideController.markFinished(GLOBAL_OWNER_ID, isAutoRunRef.current);
    isAutoRunRef.current = false;
    if (isReducedMotion) midnightRideController.setSceneNightActive(false);
  }, [isReducedMotion, stopLoop, syncHtmlNightAttr]);

  const tick = useCallback(
    (now: number) => {
      if (document.hidden) {
        lastFrameRef.current = now;
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.max(0, Math.min(250, now - lastFrameRef.current));
      lastFrameRef.current = now;
      const prev = elapsedRef.current;
      const next = prev + dt;
      elapsedRef.current = next;

      if (next < MIDNIGHT_TIMING.daylightEndMs) {
        setPhase("chime");
      } else if (next < MIDNIGHT_TIMING.nightInEndMs) {
        if (prev < MIDNIGHT_TIMING.daylightEndMs) {
          syncHtmlNightAttr(true);
          midnightRideController.setSceneNightActive(true);
        }
        setPhase("night-in");
      } else if (next < MIDNIGHT_TIMING.rideEndMs) {
        if (prev < MIDNIGHT_TIMING.nightInEndMs) {
          midnightRideAudio.playRideScore();
        }
        setPhase("ride");
        const p =
          (next - MIDNIGHT_TIMING.nightInEndMs) /
          (MIDNIGHT_TIMING.rideEndMs - MIDNIGHT_TIMING.nightInEndMs);
        setRideProgress(Math.max(0, Math.min(1, p)));
      } else if (next < MIDNIGHT_TIMING.greetingEndMs) {
        setPhase("greeting");
        setRideProgress(1);
      } else if (next < MIDNIGHT_TIMING.totalMs) {
        if (prev < MIDNIGHT_TIMING.greetingEndMs) {
          syncHtmlNightAttr(false);
        }
        setPhase("fade-out");
      } else {
        finishRide();
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    },
    [finishRide, syncHtmlNightAttr]
  );

  const startRide = useCallback(
    (isAuto: boolean) => {
      if (!ENABLE_MIDNIGHT_RIDE || !eligible) return;

      if (isReducedMotion) {
        if (!isAuto) {
          const next = !stillNight;
          setStillNight(next);
          syncHtmlNightAttr(next);
          midnightRideController.setSceneNightActive(next);
        }
        return;
      }

      if (!midnightRideController.tryClaim(GLOBAL_OWNER_ID, !isAuto)) return;

      isAutoRunRef.current = isAuto;
      if (isAuto) {
        midnightRideController.recordAutoRun();
      }

      stopLoop();
      midnightRideAudio.stopAll();
      elapsedRef.current = 0;
      lastFrameRef.current = performance.now();
      setIsPaused(false);
      setPhase("chime");
      setRideProgress(0);
      syncHtmlNightAttr(false);

      window.dispatchEvent(new CustomEvent(FAIRY_TWINKLE_EVENT));
      midnightRideAudio.playOpeningChime();

      rafRef.current = requestAnimationFrame(tick);
    },
    [eligible, isReducedMotion, stillNight, stopLoop, syncHtmlNightAttr, tick]
  );

  const handleTogglePause = () => {
    if (phase === "day") return;
    if (isPaused) {
      setIsPaused(false);
      midnightRideAudio.resume();
      lastFrameRef.current = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    } else {
      setIsPaused(true);
      stopLoop();
      midnightRideAudio.pause();
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    midnightRideAudio.setEnabled(next);
    if (next && stillNight) {
      midnightRideAudio.playOpeningChime();
    } else if (next && phase === "day") {
      startRide(false);
    } else if (next && phase === "ride" && !isPaused) {
      midnightRideAudio.playRideScore();
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setIsReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    finishRide();
  }, [pathname, finishRide]);

  useEffect(() => {
    if (!eligible) return;
    const openScene = () => {
      dialog.current?.showModal();
      startRide(false);
    };
    window.addEventListener(MIDNIGHT_PLAY_EVENT, openScene);
    return () => window.removeEventListener(MIDNIGHT_PLAY_EVENT, openScene);
  }, [eligible, startRide]);

  // Only the background version on catalogue pages can play automatically.
  useEffect(() => {
    if (isHome || !eligible || isReducedMotion) return;
    visibleSinceRef.current = null;

    const targetWaitMs = 15000 + Math.floor(Math.random() * 8000);
    const visibleSet = new Set<Element>();

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visibleSet.add(entry.target);
          else visibleSet.delete(entry.target);
        }
        if (visibleSet.size > 0) {
          if (visibleSinceRef.current === null) visibleSinceRef.current = Date.now();
        } else {
          visibleSinceRef.current = null;
        }
      },
      { threshold: 0.2 }
    );

    const scanSections = () => {
      document
        .querySelectorAll('[data-midnight-section="true"]')
        .forEach((el) => obs.observe(el));
    };
    scanSections();

    const timer = setInterval(() => {
      scanSections();
      if (
        visibleSinceRef.current !== null &&
        !document.hidden &&
        Date.now() - visibleSinceRef.current >= targetWaitMs
      ) {
        if (midnightRideController.canAutoPlay()) {
          startRide(true);
          visibleSinceRef.current = null;
        }
      }
    }, 1500);

    return () => {
      obs.disconnect();
      clearInterval(timer);
    };
  }, [isHome, eligible, isReducedMotion, pathname, startRide]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) midnightRideAudio.stopAll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopLoop();
      midnightRideAudio.stopAll();
      syncHtmlNightAttr(false);
      midnightRideController.release(GLOBAL_OWNER_ID);
    };
  }, [stopLoop, syncHtmlNightAttr]);

  if (!ENABLE_MIDNIGHT_RIDE || !eligible) {
    return null;
  }

  const isNight =
    stillNight ||
    phase === "night-in" ||
    phase === "ride" ||
    phase === "greeting";
  const showSleigh = phase === "ride";
  const darkControls = isNight || isHome;
  const showGreeting = phase === "greeting" || (isHome && stillNight);
  const isPlaying = phase !== "day";

  const scene = (
    <>
      {/* LAYER 0: 8K Full-Viewport Continuous Moonlit Village Behind Entire Website */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 transition-opacity duration-[590ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
          darkControls ? "opacity-100" : "opacity-0"
        }`}
      >
        <img
          src="/images/christmas/midnight-village.jpg"
          alt=""
          className="h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(5,13,29,0.34) 0%, rgba(11,33,73,0.18) 44%, rgba(5,13,29,0.62) 100%)",
          }}
        />
      </div>

      {/* LAYER 1: Real-time 60 FPS Twinkling Sky Stars & Golden Stardust Wake */}
      <MidnightStardustCanvas
        active={isNight && !isReducedMotion && !isPaused}
        sleighPosRef={sleighPosRef}
        emitting={showSleigh}
      />

      {/* LAYER 2: 8K Photorealistic Sleigh, Santa & Two Galloping White Horses */}
      <PhotorealisticSleighRide
        progress={rideProgress}
        visible={showSleigh}
        sleighPosRef={sleighPosRef}
      />

      {/* Warm Ivory "Merry Christmas" Glow (9.75-11.40s) */}
      {showGreeting && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 z-[15] flex justify-center px-4 ${isHome ? "top-[39%]" : "top-48"}`}
        >
          <p className={isHome
            ? "font-display text-[clamp(1.7rem,7vw,5rem)] font-bold text-[#fff3cc] drop-shadow-[0_4px_10px_#03132c]"
            : "rounded-full border border-[#E8C580]/60 bg-[#050D1D]/80 px-8 py-2 font-display text-2xl sm:text-4xl font-bold text-[#FFF8ED] backdrop-blur-md"
          }>
            Merry Christmas
          </p>
        </div>
      )}

      {/* Single Clean Floating Accessible Controls Pill */}
      <div
        role="region"
        aria-label="A Midnight Ride controls"
        className={`fixed bottom-8 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 sm:gap-1.5 whitespace-nowrap rounded-full border px-2.5 sm:px-3 py-1 sm:py-1.5 shadow-xl backdrop-blur-md transition-colors duration-[590ms] ${
          darkControls
            ? "border-[#E8C580]/55 bg-[#050D1D]/90 text-[#FFF8ED]"
            : "border-line bg-white/95 text-navy-900"
        }`}
      >
        <Sparkles className={`h-3.5 w-3.5 shrink-0 ${darkControls ? "text-[#E8C580]" : "text-amber-600"}`} />
        <span className="hidden md:inline font-mono text-[10px] font-bold uppercase tracking-wider pr-1">
          Midnight Ride
        </span>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? "Mute midnight ride" : "Play with sound"}
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            darkControls
              ? "bg-[#E8C580]/15 text-[#FFF8ED] hover:bg-[#E8C580] hover:text-[#050D1D]"
              : "bg-navy-50 text-navy-900 hover:bg-navy-900 hover:text-white"
          }`}
        >
          {soundEnabled ? (
            <>
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
              <span>Mute</span>
            </>
          ) : (
            <>
              <VolumeX className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Sound</span>
              <span className="hidden sm:inline">Play with sound</span>
            </>
          )}
        </button>

        {isPlaying && !isReducedMotion && (
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label={isPaused ? "Resume midnight ride" : "Pause midnight ride"}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              darkControls
                ? "hover:bg-white/15 text-[#FFF8ED]"
                : "hover:bg-navy-50 text-navy-700"
            }`}
          >
            {isPaused ? <Play className="h-3 w-3 shrink-0" /> : <Pause className="h-3 w-3 shrink-0" />}
            <span>{isPaused ? "Resume" : "Pause"}</span>
          </button>
        )}

        {!(isHome && isReducedMotion) && (
          <button
            type="button"
            onClick={() => startRide(false)}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              darkControls
                ? "hover:bg-[#E8C580] hover:text-[#050D1D] text-[#E8C580]"
                : "hover:bg-navy-900 hover:text-white text-navy-800"
            }`}
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            <span>{isReducedMotion ? (stillNight ? "Daylight" : "Night View") : "Replay"}</span>
          </button>
        )}
      </div>
    </>
  );

  if (!isHome) return isPlaying || stillNight ? scene : null;

  return (
    <dialog
      ref={dialog}
      aria-label="Midnight Ride"
      onCancel={finishRide}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-[#050d1d] p-0 text-white backdrop:bg-[#050d1d]"
    >
      <button
        type="button"
        onClick={finishRide}
        aria-label="Close Midnight Ride"
        className="absolute right-4 top-4 z-50 rounded-full border border-white/50 bg-black/40 p-3 hover:bg-black/70"
      >
        <X size={20} />
      </button>
      {(isPlaying || stillNight) && scene}
    </dialog>
  );
}
