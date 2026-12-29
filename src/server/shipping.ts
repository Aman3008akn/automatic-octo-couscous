// Server only. Keep the national PIN index and pickup coordinates out of client bundles.
// Coordinates are stored in ten-thousandths of a degree. See docs/shipping.md.
type Point = readonly [number, number];
const pins: Record<string, Point | undefined> = require("./shipping-pins.json");

export const PIN_PATTERN = /^[1-9]\d{5}$/;
export function hasPickupPin(pin: string) {
  return PIN_PATTERN.test(pin) && !!pins[pin];
}

function distanceKm([lat1, lon1]: Point, [lat2, lon2]: Point) {
  const radians = Math.PI / 1_800_000;
  const a = Math.sin((lat2 - lat1) * radians / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) *
    Math.sin((lon2 - lon1) * radians / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function rateForKm(km: number) {
  if (km <= 50) return 3900;
  if (km <= 300) return 5900;
  if (km <= 1000) return 7900;
  return 9900;
}

export type DeliveryQuote = {
  pin: string;
  status: "free" | "waiting" | "standard" | "distance";
  shippingCents: number;
  distanceKm?: number;
};

export function quoteDelivery(
  pickupPins: Iterable<string | null | undefined>,
  destination: string,
  waived: boolean,
): DeliveryQuote {
  const pin = PIN_PATTERN.test(destination) ? destination : "";
  if (waived) return { pin, status: "free", shippingCents: 0 };

  const buyer = pins[pin];
  const standard: DeliveryQuote = { pin, status: "standard", shippingCents: 9900 };
  let farthest = -1;
  const uniquePins = new Set(pickupPins);
  if (uniquePins.size === 0) return standard;
  for (const origin of uniquePins) {
    const key = origin?.trim() ?? "";
    if (!hasPickupPin(key)) return standard;
    if (buyer) farthest = Math.max(farthest, distanceKm(pins[key]!, buyer));
  }
  if (!pin) return { pin, status: "waiting", shippingCents: 0 };
  if (!buyer) return standard;

  // Compare the unrounded distance with the inclusive upper bounds.
  return { pin, status: "distance", distanceKm: Math.ceil(farthest), shippingCents: rateForKm(farthest) };
}

export function withDelivery<T extends { subtotalCents: number; taxCents: number; shippingCents: number; totalCents: number }>(
  prices: T, pickupPins: Iterable<string | null | undefined>, pin: string,
) {
  // Retain existing free-delivery eligibility, including cart-level promotions.
  const delivery = quoteDelivery(pickupPins, pin, prices.shippingCents === 0 || prices.subtotalCents >= 99900);
  const { shippingCents } = delivery;
  return {
    ...prices, delivery, shippingCents,
    totalCents: prices.subtotalCents + prices.taxCents + shippingCents,
  };
}
