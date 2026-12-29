export const CART_UPDATED_EVENT = "cartygo:cart-updated";
export const CART_FLY_EVENT = "cartygo:cart-fly";
export const CART_LANDED_EVENT = "cartygo:cart-landed";
const CART_CHANNEL_NAME = "cartygo:cart-sync";

/** Notify Header and any open tabs immediately when cart contents or count change. */
export function notifyCartUpdated(cartCount?: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CART_UPDATED_EVENT, { detail: { cartCount } }));
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const bc = new BroadcastChannel(CART_CHANNEL_NAME);
      bc.postMessage({ cartCount, ts: Date.now() });
      bc.close();
    } catch {
      // BroadcastChannel is optional in restricted environments.
    }
  }
}

/** Subscribe to cross-tab cart mutations for the signed-in browser session. */
export function subscribeCrossTabCart(onUpdate: (cartCount?: number) => void) {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return () => {};
  }
  try {
    const bc = new BroadcastChannel(CART_CHANNEL_NAME);
    bc.onmessage = (event: MessageEvent<{ cartCount?: number }>) => {
      onUpdate(event.data?.cartCount);
    };
    return () => bc.close();
  } catch {
    return () => {};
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
