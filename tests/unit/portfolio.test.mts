// Portfolio categories and running order. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { adjacentRepeats, categoryOf, resolutionFlag, sequencePortfolio, type CuratedPhoto } from "../../src/features/media/portfolio.ts";
import { justifiedRows } from "../../src/features/public/rows.ts";

const photo = (id: string, category: CuratedPhoto["category"], score: number, extra: Partial<CuratedPhoto> = {}): CuratedPhoto =>
  ({ id, category, score, flags: [], group: null, ...extra });

test("legacy image types map onto the portfolio categories", () => {
  assert.equal(categoryOf("headshot"), "beauty");
  assert.equal(categoryOf("Polaroid"), "digital");
  assert.equal(categoryOf("editorial"), "editorial");
  assert.equal(categoryOf("portfolio"), null);
  assert.equal(categoryOf(null), null);
});

test("only small originals are flagged low resolution", () => {
  assert.equal(resolutionFlag(950, 1267), "low_resolution");
  assert.equal(resolutionFlag(2000, 3000), null);
  assert.equal(resolutionFlag(null, 3000), null);
});

test("the book opens hero, beauty, full body, editorial, commercial; digitals last", () => {
  const photos = [
    photo("d1", "digital", 9),
    photo("c1", "commercial", 6),
    photo("e1", "editorial", 9),
    photo("e2", "editorial", 7),
    photo("b1", "beauty", 8),
    photo("f1", "full_body", 7),
    photo("r1", "runway", 5),
  ];
  const order = sequencePortfolio(photos);
  assert.deepEqual(order.slice(0, 5), ["e1", "b1", "f1", "e2", "c1"]);
  assert.equal(order.at(-1), "d1");
  assert.equal(order.length, photos.length);
});

test("the cover staff chose leads, and flagged photos sink", () => {
  const photos = [photo("a", "editorial", 9, { flags: ["blurry", "low_resolution"] }), photo("b", "editorial", 7), photo("c", "beauty", 6)];
  assert.equal(sequencePortfolio(photos)[0], "b");
  assert.equal(sequencePortfolio(photos, { coverId: "c" })[0], "c");
});

test("photos from the same look are kept apart when possible", () => {
  const photos = [photo("a", "editorial", 9, { group: "x" }), photo("b", "editorial", 9, { group: "x" }), photo("c", "commercial", 5)];
  const order = sequencePortfolio(photos);
  assert.deepEqual(adjacentRepeats(order, photos), []);
});

test("rows pair portraits and give a landscape its own row", () => {
  const rows = justifiedRows([0.75, 0.66, 1.5, 0.8], 2);
  assert.deepEqual(rows.map((row) => row.map((item) => item.index)), [[0, 1], [2], [3]]);
});

test("softness is judged against the model's own set", async () => {
  const { softPhotos } = await import("../../src/features/media/portfolio.ts");
  const set = [{ id: "a", sharpness: 20 }, { id: "b", sharpness: 18 }, { id: "c", sharpness: 15 }, { id: "d", sharpness: 7 }, { id: "e", sharpness: null }];
  assert.deepEqual([...softPhotos(set)], ["d"]);
  assert.equal(softPhotos(set.slice(0, 2)).size, 0);
});
