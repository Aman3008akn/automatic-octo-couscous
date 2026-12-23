"use client";

import Link from "next/link";
import { useSnowfall } from "@/components/layout/snowfall-preference";
import { ArrowRight, CirclePlay, Snowflake } from "lucide-react";
import { Snowfall } from "@/components/layout/christmas-effects";
import { ENABLE_MIDNIGHT_RIDE } from "@/lib/seasonal-theme";
import { MIDNIGHT_PLAY_EVENT } from "@/lib/midnight-ride-controller";
import { storefrontCategories } from "@/lib/storefront-categories";
import styles from "./christmas-shop.module.css";

function Stars() {
  return (
    <svg aria-hidden="true" viewBox="0 0 66 40" fill="currentColor">
      <path d="M39 0c1.7 16 3 18 16 20-13 2-14.3 4-16 20-1.7-16-3-18-16-20C36 18 37.3 16 39 0Z" />
      <path d="M11 4c.8 7 2 8.3 9 9-7 1-8.2 2-9 10-.8-8-2-9-9-10 7-.7 8.2-2 9-9ZM61 3l1.2 4.8L66 9l-3.8 1L61 15l-1.2-5-4-1 4-1.2Z" />
    </svg>
  );
}

function Holly() {
  return (
    <svg aria-hidden="true" viewBox="0 0 84 36" fill="none">
      <path d="M0 23Q28 24 68 17" stroke="#c49a52" />
      <path d="M69 19Q64 3 55 7Q51 8 46 2Q46 11 41 11Q50 19 55 16Q62 16 69 19Z" fill="#215c40"/>
      <path d="M68 20Q54 17 51 26Q49 31 42 31Q52 35 55 32Q56 30 60 32Q60 26 68 20Z" fill="#398255"/>
      <path d="M49 7Q58 13 67 18M52 29L67 20" stroke="#c9b777" strokeWidth=".9"/>
      <circle cx="69" cy="13" r="4.5" fill="#c42630"/>
      <circle cx="67" cy="22" r="5" fill="#a51421"/>
      <circle cx="76" cy="20" r="5" fill="#dc2b26"/>
      <path d="M67 12l1-1m-3 10 1-1m8-1 1-1" stroke="#ffb896" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

export function ChristmasShop() {
  const { snow, setSnow } = useSnowfall();

  return (
    <div className={styles.shop}>
      <section className={styles.hero} aria-labelledby="christmas-title">
        <picture>
          <source media="(max-width: 639px)" srcSet="/images/christmas/christmas-morning-mobile.webp" />
          <img
            src="/images/christmas/christmas-morning.webp"
            alt=""
            fetchPriority="high"
            className={styles.art}
          />
        </picture>
        {snow && <Snowfall />}
        <div className={styles.message}>
          <h1 id="christmas-title">
            <span className={styles.script}><Stars />Merry<Stars /></span>
            Christmas
          </h1>
          <p>Find a little magic for everyone on your list.</p>
          <div className={styles.actions}>
            <a href="#christmas-gifts" className={styles.primary}>
              Shop gifts <ArrowRight aria-hidden="true" />
            </a>
            {ENABLE_MIDNIGHT_RIDE && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event(MIDNIGHT_PLAY_EVENT))}
                aria-haspopup="dialog"
                className={styles.play}
              >
                <CirclePlay aria-hidden="true" /> Midnight Ride
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          className={styles.snow}
          aria-label="Snowfall"
          aria-pressed={snow}
          title={snow ? "Turn off snowfall" : "Turn on snowfall"}
          onClick={() => setSnow(!snow)}
        >
          <Snowflake size={18} aria-hidden="true" />
        </button>
      </section>
      <section id="christmas-gifts" className={styles.gifts} aria-labelledby="gifts-title">
        <h2 id="gifts-title"><Holly />Gifts by category<Holly /></h2>
        <div className={styles.categories}>
          {storefrontCategories.map(([name, slug], index) => (
            <Link key={slug} href={`/search?categorySlug=${slug}#products`}>
              <span
                aria-hidden="true"
                className={styles.gift}
                style={{ backgroundPosition: `${(index % 4) * 100 / 3}% ${index < 4 ? 0 : 100}%` }}
              />
              {name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
