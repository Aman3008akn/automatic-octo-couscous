import { describe, expect, it } from "vitest";
import { onePerBrand, orderLines, priceCart, priceCartLine } from "../src/lib/christmas-spin";

describe("Christmas product offers", () => {
  it("keeps the first eligible variant for each brand, ignoring case and whitespace", () => {
    const products = ["Blue  Bell", "  ", "blue bell", "Amber"].map((brand, index) => ({
      variantId: String(index), brand, title: "Gift", imageUrl: null,
    }));
    expect(onePerBrand(products).map(({ brand, variantId }) => [brand, variantId]))
      .toEqual([["Amber", "3"], ["Blue Bell", "0"]]);
  });

  it("charges exactly 100 paise for a single promotional product, delivered", () => {
    const line = priceCartLine(29900, 1, true);
    expect(priceCart(line.lineTotalCents, line.spinOffer)).toEqual({
      subtotalCents: 100, shippingCents: 0, taxCents: 0, totalCents: 100,
    });
  });

  it("prices one unit at ₹1 and snapshots extra units at their regular price", () => {
    const line = { quantity: 3, ...priceCartLine(29900, 3, true) };
    expect(line.lineTotalCents).toBe(59900);
    const items = orderLines(line);
    expect(items.map(i => [i.quantity, i.unitPriceCents])).toEqual([[1, 100], [2, 29900]]);
    expect(items.reduce((sum, i) => sum + i.lineTotalCents, 0)).toBe(line.lineTotalCents);
    expect(priceCart(line.lineTotalCents, true)).toMatchObject({
      shippingCents: 9900, taxCents: 10764, totalCents: 80564,
    });
  });

  it("keeps normal shipping and tax rules for full-price products", () => {
    expect(priceCartLine(29900, 1, false).unitPriceCents).toBe(29900);
    expect(priceCart(29900, false).totalCents).toBe(45182);
    expect(priceCart(99900, false).shippingCents).toBe(0);
    expect(priceCart(99800 + 100, true)).toMatchObject({ shippingCents: 0, taxCents: 17964 });
  });
});
