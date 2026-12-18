import { test } from "node:test";
import assert from "node:assert/strict";
import { justifiedRows, rowImageSizes } from "../../src/features/public/rows.ts";

// The widest width a sizes hint asks for on a full-width (1280px) desktop page.
const desktop = (sizes: string) => Number(sizes.split(", ").pop()!.replace("px", ""));

test("a landscape photo alone in its row asks for the full container width", () => {
  const [row] = justifiedRows([1.5], 2);
  const sizes = rowImageSizes(row, row[0], { gap: 24, phone: "100vw" });
  assert.equal(desktop(sizes), 1280);
  assert.match(sizes, /^\(max-width: 767px\) 100vw, \(max-width: 1327px\) calc\(1 \* \(100vw - 48px\)\), 1280px$/);
});

test("two portraits share the row in proportion to their shapes, minus the gap", () => {
  const [row] = justifiedRows([0.75, 0.5], 2);
  const first = desktop(rowImageSizes(row, row[0], { gap: 24, phone: "100vw" }));
  const second = desktop(rowImageSizes(row, row[1], { gap: 24, phone: "100vw" }));
  assert.equal(first, Math.ceil(0.6 * 1280 - 14));
  assert.equal(second, Math.ceil(0.4 * 1280 - 10));
  assert.ok(first + second <= 1280 - 24 + 2);
});

test("a lone portrait shown at half width asks for half the container", () => {
  const [row] = justifiedRows([0.75], 2);
  assert.equal(desktop(rowImageSizes(row, row[0], { gap: 24, phone: "100vw", half: true })), 640);
});

test("two digitals side by side each ask for half the row, not a quarter", () => {
  const [row] = justifiedRows([0.66, 0.7], 4);
  const sizes = rowImageSizes(row, row[0], { gap: 16, phone: "50vw" });
  assert.ok(desktop(sizes) > 600, sizes);
  assert.match(sizes, /^\(max-width: 767px\) 50vw, /);
});
