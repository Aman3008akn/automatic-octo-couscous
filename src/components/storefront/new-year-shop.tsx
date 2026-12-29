"use client";

import Link from "next/link";
import { ArrowRight, PartyPopper } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getNewYearCountdown } from "@/lib/new-year";
import { storefrontCategories } from "@/lib/storefront-categories";
import { showFireworks } from "./new-year-fireworks";
import styles from "./new-year-shop.module.css";

function Stars() {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 32" fill="currentColor">
      <path d="M0 16 34 15v2ZM47 0c1.5 12 2.5 14 13 16-10.5 2-11.5 4-13 16-1.5-12-2.5-14-13-16C44.5 14 45.5 12 47 0Z" />
      <path d="m59 0 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" />
    </svg>
  );
}

const units = [
  ["days", "days"], ["hours", "hrs"], ["minutes", "min"], ["seconds", "sec"],
] as const;

function Countdown() {
  const [time, setTime] = useState<ReturnType<typeof getNewYearCountdown>>();

  useEffect(() => {
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = Date.now();
      const remaining = getNewYearCountdown(now);
      setTime(remaining);
      if (remaining) timer = window.setTimeout(update, 1000 - now % 1000);
      else document.removeEventListener("visibilitychange", update);
    }
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  if (time === null) {
    return <p className={styles.greeting}>Here’s to a bright start to 2027!</p>;
  }
  return (
    <div className={styles.countdown} role="timer" aria-label="Time until New Year in India">
      {units.map(([unit, short]) => (
        <span key={unit}>
          <strong>{time?.[unit] ?? "––"}</strong>
          <span className={styles.unit}>{unit}</span>
          <span aria-hidden="true" className={styles.shortUnit}>{short}</span>
        </span>
      ))}
    </div>
  );
}

export function NewYearShop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stopFireworks = useRef<() => void>();

  useEffect(() => () => stopFireworks.current?.(), []);

  function celebrate() {
    stopFireworks.current?.();
    if (canvas.current) stopFireworks.current = showFireworks(canvas.current);
  }

  return (
    <div className={styles.shop}>
      <section className={styles.hero} aria-labelledby="new-year-title">
        <picture>
          <source media="(max-width: 639px)" srcSet="/images/new-year/2027-mobile.webp" />
          <img src="/images/new-year/2027.webp" alt="" fetchPriority="high" className={styles.art} />
        </picture>
        <canvas aria-hidden="true" ref={canvas} className={styles.fireworks} />
        <div className={styles.message}>
          <h1 id="new-year-title">
            <span className={styles.script}><Stars />Happy<Stars /></span>{" "}
            New Year<span className="sr-only"> 2027</span>
          </h1>
          <Countdown />
          <div className={styles.actions}>
            <a href="#new-year-picks" className={styles.primary}>
              Shop now <ArrowRight aria-hidden="true" />
            </a>
            <button type="button" onClick={celebrate} className={styles.celebrate}>
              <PartyPopper aria-hidden="true" /> Celebrate
            </button>
          </div>
        </div>
      </section>

      <section className={styles.categories} aria-labelledby="shop-categories">
        <h2 id="shop-categories"><Stars />Shop by category<Stars /></h2>
        <div className={styles.grid}>
          {storefrontCategories.map(([name, slug], index) => (
            <Link key={slug} href={`/search?categorySlug=${slug}#products`}>
              <span className={styles.disc} aria-hidden="true">
                <span
                  className={styles.product}
                  style={{ backgroundPosition: `${(index % 4) * 100 / 3}% ${index < 4 ? 0 : 100}%` }}
                />
              </span>
              {name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
