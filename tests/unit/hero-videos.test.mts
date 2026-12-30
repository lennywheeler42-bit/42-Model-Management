// Hero videos: every cut's files exist and each board gets the right one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { boardHeroEdit, HERO_EDITS, heroFiles } from "../../src/lib/hero-videos.ts";

test("every hero video has its wide and tall cut and posters", () => {
  for (const edit of HERO_EDITS) for (const file of Object.values(heroFiles(edit))) if (file) {
    assert.ok(existsSync(new URL(`../../public${file}`, import.meta.url)), file);
  }
});

test("a board gets its own cut, else its parent's, else the roster's", () => {
  assert.equal(boardHeroEdit("women"), "women");
  assert.equal(boardHeroEdit("women/curve"), "women");
  assert.equal(boardHeroEdit("men/commercial"), "commercial");
  assert.equal(boardHeroEdit("women/development"), "development");
  assert.equal(boardHeroEdit("influencers"), "models");
  assert.equal(boardHeroEdit("studio"), "models");
  assert.equal(boardHeroEdit("opening"), "models");
});

test("teens boards only ever show the teens cut", () => {
  for (const path of ["teens", "teens/girls", "teens/commercial"]) assert.equal(boardHeroEdit(path), "teens");
});
