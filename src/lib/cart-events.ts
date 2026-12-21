export const CART_UPDATED_EVENT = "cartygo:cart-updated";

/** Notify Header and any listeners immediately when cart contents or count change. */
export function notifyCartUpdated(cartCount?: number) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CART_UPDATED_EVENT, { detail: { cartCount } }));
  }
}
