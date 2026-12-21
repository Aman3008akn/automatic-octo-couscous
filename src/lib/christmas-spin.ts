export type SpinProduct = {
  variantId: string;
  brand: string;
  title: string;
  imageUrl: string | null;
};

export type SpinResult =
  | { kind: "offer"; product: SpinProduct }
  | { kind: "miss" }
  | { kind: "redeemed" };

export type SpinState = {
  signedIn: boolean;
  products: SpinProduct[];
  result: SpinResult | null;
};

// Candidates arrive cheapest first, with a stable tie-breaker for the same price.
export function onePerBrand(candidates: SpinProduct[]) {
  const brands = new Map<string, SpinProduct>();
  for (const item of candidates) {
    const brand = item.brand.trim().replace(/\s+/g, " ");
    const key = brand.toLowerCase();
    if (brand && !brands.has(key)) brands.set(key, { ...item, brand });
  }
  return [...brands.values()].sort((a, b) => a.brand.localeCompare(b.brand, "en"));
}

export const SPIN_PRICE = 100; // 100 paise, including any tax on the promotional unit

export function priceCartLine(priceCents: number, quantity: number, hasOffer: boolean) {
  const spinOffer = hasOffer && quantity > 0 && priceCents >= SPIN_PRICE;
  return {
    spinOffer,
    unitPriceCents: spinOffer ? SPIN_PRICE : priceCents,
    regularPriceCents: priceCents,
    lineTotalCents: spinOffer
      ? SPIN_PRICE + (quantity - 1) * priceCents
      : quantity * priceCents,
  };
}

export function priceCart(subtotalCents: number, hasOffer: boolean) {
  const regularSubtotal = subtotalCents - (hasOffer ? SPIN_PRICE : 0);
  const shippingCents = regularSubtotal > 0 && subtotalCents < 99900 ? 9900 : 0;
  const taxCents = Math.round(regularSubtotal * 0.18);
  return { subtotalCents, shippingCents, taxCents, totalCents: subtotalCents + shippingCents + taxCents };
}

// Persist and email two price snapshots if the customer also buys regular units.
export function orderLines<T extends ReturnType<typeof priceCartLine> & { quantity: number }>(item: T) {
  if (!item.spinOffer || item.quantity === 1) return [item];
  const quantity = item.quantity - 1;
  return [
    { ...item, quantity: 1, lineTotalCents: SPIN_PRICE },
    { ...item, quantity, ...priceCartLine(item.regularPriceCents, quantity, false) },
  ];
}
