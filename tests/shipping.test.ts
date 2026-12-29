import { describe, expect, it } from "vitest";
import { hasPickupPin, quoteDelivery, rateForKm, withDelivery } from "../src/server/shipping";

describe("PIN-based delivery", () => {
  it.each([[0, 3900], [50, 3900], [50.001, 5900], [300, 5900], [300.01, 7900],
    [1000, 7900], [1000.01, 9900]])("uses inclusive thresholds at %d km", (km, charge) => {
    expect(rateForKm(km!)).toBe(charge);
  });

  it.each([
    ["110001", 3900], ["201301", 3900], ["122001", 3900], ["302001", 5900],
    ["226001", 7900], ["400001", 9900], ["560001", 9900],
  ] as const)("quotes Delhi to %s using the PIN index", (pin, charge) => {
    const quote = quoteDelivery(["110001"], pin, false);
    expect(quote.status).toBe("distance");
    expect(quote.shippingCents).toBe(charge);
    expect(quoteDelivery([pin], "110001", false).shippingCents).toBe(charge);
  });

  it("charges the farthest pickup just once and does not expose pickup PINs", () => {
    const quote = quoteDelivery(["302001", "226001", "226001", "110001"], "201301", false);
    expect(quote.shippingCents).toBe(7900);
    expect(JSON.stringify(quote)).not.toContain("226001");
  });

  it("keeps the standard one-time rate for unmapped or missing locations", () => {
    for (const origin of ["", null, "999999", "not a PIN"]) {
      expect(quoteDelivery(["110001", origin], "201301", false)).toMatchObject({ status: "standard", shippingCents: 9900 });
    }
    expect(quoteDelivery(["110001"], "999999", false).status).toBe("standard");
    expect(quoteDelivery(["110001"], "", false).status).toBe("waiting");
    expect(hasPickupPin("110001")).toBe(true);
    expect(hasPickupPin("11000")).toBe(false);
  });

  it("replaces the old shipping component without double counting or changing tax", () => {
    const base = { subtotalCents: 40100, shippingCents: 9900, taxCents: 7218, totalCents: 57218 };
    expect(withDelivery(base, ["110001"], "201301")).toMatchObject({
      subtotalCents: 40100, taxCents: 7218, shippingCents: 3900, totalCents: 51218,
    });
    expect(withDelivery({ ...base, subtotalCents: 99899 }, ["110001"], "201301").shippingCents).toBe(3900);
    expect(withDelivery({ ...base, subtotalCents: 99900 }, [null], "201301").shippingCents).toBe(0);
    expect(withDelivery({ ...base, shippingCents: 0 }, ["110001"], "201301").shippingCents).toBe(0);
  });
});
