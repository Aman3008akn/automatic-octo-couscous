export const CART_UPDATED_EVENT = "cartygo:cart-updated";
export const CART_FLY_EVENT = "cartygo:cart-fly";
export const CART_LANDED_EVENT = "cartygo:cart-landed";

/** Notify Header and any listeners immediately when cart contents or count change. */
export function notifyCartUpdated(cartCount?: number) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CART_UPDATED_EVENT, { detail: { cartCount } }));
  }
}

/** Trigger the gift-wrapping fly-to-cart animation starting from the clicked element. */
export function notifyCartFly(sourceEl?: Element | null) {
  if (typeof window === "undefined") return;
  const rect = sourceEl?.getBoundingClientRect();
  const startX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const startY = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.65;
  window.dispatchEvent(new CustomEvent(CART_FLY_EVENT, { detail: { startX, startY } }));
}
