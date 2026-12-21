"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, Gift, Snowflake, Truck } from "lucide-react";
import type { SpinProduct, SpinState } from "@/lib/christmas-spin";
import { notifyCartUpdated } from "@/lib/cart-events";
import { addSpinProduct, spinOnce } from "@/server/christmas-spin";
import styles from "./spin-wheel.module.css";

function ProductPhoto({ product }: { product: SpinProduct }) {
  const [broken, setBroken] = useState(false);
  return product.imageUrl && !broken
    ? <img src={product.imageUrl} alt="" onError={() => setBroken(true)} />
    : <Gift aria-hidden="true" />;
}

function Wheel({ products, angle }: { products: SpinProduct[]; angle: number }) {
  const slots = [...products, null];
  const step = 360 / slots.length;
  const colors = slots.map((item, i) => item ? (i % 2 ? "#fff1ce" : "#b32636") : "#0e5948");
  const slices = colors.map((color, i) =>
    `${color} ${i * step}deg ${(i + 1) * step - 0.45}deg, #e1ab54 ${(i + 1) * step - 0.45}deg ${(i + 1) * step}deg`
  );
  const dense = slots.length > 8;

  return (
    <div className={styles.rim} aria-hidden="true">
      <div className={styles.pointer} />
      <div
        className={styles.wheel}
        style={{
          background: `conic-gradient(from ${-step / 2}deg, ${slices.join(",")})`,
          transform: `rotate(${angle}deg)`,
        }}
      >
        {slots.map((product, index) => (
          <div key={product?.variantId ?? "miss"} className={styles.slot} style={{
            transform: `rotate(${step * index}deg)`,
            color: product && index % 2 ? "#144437" : "#fffaf0",
            "--photo-size": `${Math.min(17, 151 / slots.length)}%`,
          } as CSSProperties}>
            {dense ? <b className={styles.number}>{index + 1}</b> : product ? (
              <>
                <span className={styles.photo}><ProductPhoto product={product} /></span>
                <span className={styles.brand}>{product.brand}</span>
              </>
            ) : (
              <span className={styles.miss}><Snowflake />Better luck<br />next time</span>
            )}
          </div>
        ))}
      </div>
      <div className={styles.hub}><Gift strokeWidth={1.65} /></div>
    </div>
  );
}

type Props = {
  state: SpinState;
  onChange: (next: SpinState) => void;
  onClose: () => void;
};

export function SpinWheel({ state, onChange, onClose }: Props) {
  const { products, signedIn, result } = state;
  const router = useRouter();
  const [angle, setAngle] = useState(0);
  const [showList, setShowList] = useState(products.length > 7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  async function spin() {
    if (busy || result || !signedIn) return;
    setBusy(true);
    setError("");
    try {
      const next = await spinOnce(products.map((product) => product.variantId));
      const outcome = next.result;
      if (!outcome || !next.products.length) {
        onChange(next);
        if (!outcome) setError("Stock changed. Check the updated wheel before spinning.");
        setBusy(false);
        return;
      }
      const index = outcome.kind === "offer"
        ? products.findIndex((p) => p.variantId === outcome.product.variantId)
        : products.length;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setAngle(360 * 5 - index * 360 / (products.length + 1));
      timer.current = setTimeout(() => {
        onChange(next);
        setBusy(false);
      }, reduced ? 0 : 3550);
    } catch {
      setError("Couldn’t load your result. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function addOffer() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await addSpinProduct();
      if (!response.ok) {
        setError(response.error);
        return;
      }
      notifyCartUpdated(response.cartCount);
      onClose();
      router.push("/cart");
    } catch {
      setError("Couldn’t open your cart. Your result is saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.panel}>
      <div className={styles.art}>
        {result?.kind === "offer" ? (
          <div className={styles.winner}><ProductPhoto product={result.product} /></div>
        ) : products.length && result?.kind !== "redeemed" ? (
          <Wheel products={products} angle={angle} />
        ) : (
          <div className={styles.winner}><Gift /></div>
        )}
      </div>
      <div className={styles.copy} aria-live="polite">
        <div className={styles.eyebrow}><Snowflake /> Christmas special <Snowflake /></div>
        {result?.kind === "offer" ? (
          <>
            <h2>It’s yours for ₹1!</h2>
            <p className={styles.title}>{result.product.title}</p>
            <p>One unit for ₹1 total when ordered alone. Your offer is saved to this account, subject to stock.</p>
            <button className={styles.action} onClick={addOffer} disabled={busy}>
              {busy ? "Opening cart…" : "Add to cart · ₹1"} <ArrowRight />
            </button>
          </>
        ) : result || !products.length ? (
          <>
            <h2>{result?.kind === "miss" ? "Better luck next time" : result ? "Offer used" : "No offers right now"}</h2>
            <p>{result?.kind === "miss" ? "Your free spin is complete. No purchase is needed." :
              result ? "Your ₹1 item was included in your order." : "There are no eligible products in stock."}</p>
            <button className={styles.action} onClick={onClose}>Continue shopping</button>
          </>
        ) : (
          <>
            <h2>Lucky Spin</h2>
            <p className={styles.title}>Get a product for <strong>₹1</strong></p>
            <p>One free spin per account. No purchase required.</p>
            <div className={styles.perk}><Truck /> Free delivery when ordered alone</div>
            {signedIn ? (
              <button className={styles.action} disabled={busy} onClick={spin}>
                {busy ? "Spinning…" : "Spin for free"} {!busy && <ArrowRight />}
              </button>
            ) : (
              <Link className={styles.action} onClick={onClose} href="/login?callbackUrl=%2F%3Fspin%3D1">
                Sign in to spin <ArrowRight />
              </Link>
            )}
            <button type="button" className={styles.details} aria-expanded={showList} disabled={busy}
              onClick={() => setShowList(!showList)}>
              {showList ? "Hide products" : `View all ${products.length} products`}
            </button>
            <p className={styles.terms}>Each of the {products.length + 1} slots is equally likely. One says “Better luck next time”.</p>
          </>
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
      {!result && showList && (
        <ol className={styles.list}>
          {products.map((product, index) => (
            <li key={product.variantId}>
              <span>{index + 1}</span>
              <div><ProductPhoto product={product} /></div>
              <span><b>{product.brand}</b>{product.title}</span>
            </li>
          ))}
          <li><span>{products.length + 1}</span><Snowflake />Better luck next time</li>
        </ol>
      )}
    </div>
  );
}
