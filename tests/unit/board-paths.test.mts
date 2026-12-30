// Board pages include talent on sub-boards ("Women" lists Women / Fashion, …).
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardAndDescendantPaths, cardBoard, cardPhoto } from "../../src/features/public/board-paths.ts";

const boards = [{ path: "women" }, { path: "women/fashion" }, { path: "women/commercial" }, { path: "womenswear" }, { path: "men" }, { path: "men/fashion" }];

test("a parent board includes its sub-boards, not look-alike names", () => {
  assert.deepEqual(boardAndDescendantPaths(boards, "women"), ["women", "women/fashion", "women/commercial"]);
  assert.deepEqual(boardAndDescendantPaths(boards, "women/fashion"), ["women/fashion"]);
});

test("cards are labelled with the board being viewed, else its sub-board", () => {
  const talentBoards = [{ path: "fitness-athletics", name: "Fitness & Athletics" }, { path: "men/commercial", name: "Men / Commercial" }];
  assert.equal(cardBoard(talentBoards, "men")?.name, "Men / Commercial");
  assert.equal(cardBoard(talentBoards, "fitness-athletics")?.name, "Fitness & Athletics");
  assert.equal(cardBoard(talentBoards)?.name, "Fitness & Athletics");
});

test("each board shows its own photo; other boards and the roster keep the profile picture", () => {
  const talentBoards = [{ path: "women/fashion", image_path: null }, { path: "fitness-athletics", image_path: "fitness.jpg", image_alt: "In the gym" }];
  assert.deepEqual(cardPhoto(talentBoards, "fitness-athletics"), { path: "fitness.jpg", alt: "In the gym" });
  assert.equal(cardPhoto(talentBoards, "women"), null);
  assert.equal(cardPhoto(talentBoards), null);
  assert.deepEqual(cardPhoto([{ path: "women/fashion", image_path: "fashion.jpg" }], "women"), { path: "fashion.jpg", alt: null }, "a parent board uses the sub-board's photo");
});
