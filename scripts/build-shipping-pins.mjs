// Run with the India Post GeoJSON Lines export described in docs/shipping.md.
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const rows = createInterface({ input: createReadStream(process.argv[2]), crlfDelay: Infinity });
const sums = new Map();
for await (const row of rows) {
  if (!row.trim()) continue;
  const { properties, geometry } = JSON.parse(row);
  const pin = String(properties.Pincode).trim();
  if (!/^[1-9]\d{5}$/.test(pin)) continue;
  const total = sums.get(pin) ?? { x: 0, y: 0, area: 0 };
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    // Accumulate area-weighted centroids of all parts, subtracting interior rings.
    for (const [index, ring] of polygon.entries()) {
      let twiceArea = 0, x = 0, y = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[(i + 1) % ring.length];
        const cross = x1 * y2 - x2 * y1;
        twiceArea += cross;
        x += (x1 + x2) * cross;
        y += (y1 + y2) * cross;
      }
      const sign = Math.sign(twiceArea) * (index === 0 ? 1 : -1);
      total.x += sign * x / 3;
      total.y += sign * y / 3;
      total.area += sign * twiceArea;
    }
  }
  sums.set(pin, total);
}

const pins = {};
for (const [pin, { x, y, area }] of sums) {
  const lat = Math.round(y / area * 10000);
  const lon = Math.round(x / area * 10000);
  if (lat >= 60000 && lat < 380000 && lon > 670000 && lon < 990000) pins[pin] = [lat, lon];
}
if (Object.keys(pins).length < 18000) throw new Error("Incomplete PIN boundary data");
writeFileSync(new URL("../src/server/shipping-pins.json", import.meta.url), JSON.stringify(pins) + "\n");
console.log("PIN centres saved", Object.keys(pins).length);
