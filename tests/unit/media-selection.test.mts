// Choosing several photos on the Media tab. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { selectionPlan, toggleSelection } from "../../src/features/media/selection.ts";

const photos = [
  { id: "a", public: true }, { id: "b", public: false }, { id: "c", public: false, review_status: "pending" as const },
  { id: "d", public: true }, { id: "e", public: false, review_status: "approved" as const },
];
const ids = photos.map((photo) => photo.id);
const names = (list: { id: string }[]) => list.map((photo) => photo.id);

test("only chosen photos change, and only those not already there", () => {
  const plan = selectionPlan(photos, new Set(["a", "b", "c", "e"]));
  assert.deepEqual(names(plan.toShow), ["b", "e"]);
  assert.deepEqual(names(plan.toHide), ["a"]);
  assert.deepEqual(names(plan.needApproval), ["c"]);
});

test("a photo that is gone (archived since it was ticked) is ignored", () => {
  assert.deepEqual(selectionPlan(photos, new Set(["gone"])).chosen, []);
});

test("a click ticks and unticks one photo", () => {
  const once = toggleSelection(new Set(), ids, "b");
  assert.deepEqual([...once], ["b"]);
  assert.deepEqual([...toggleSelection(once, ids, "b")], []);
});

test("shift-click fills the range in either direction, and clears it the same way", () => {
  assert.deepEqual([...toggleSelection(new Set(["b"]), ids, "d", "b")].sort(), ["b", "c", "d"]);
  assert.deepEqual([...toggleSelection(new Set(["d"]), ids, "b", "d")].sort(), ["b", "c", "d"]);
  assert.deepEqual([...toggleSelection(new Set(ids), ids, "c", "a")].sort(), ["d", "e"]);
});

test("a range from a photo no longer showing ticks just the one clicked", () => {
  assert.deepEqual([...toggleSelection(new Set(), ids, "c", "gone")], ["c"]);
});
