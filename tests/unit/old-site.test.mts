// Old website addresses. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { oldSiteTarget } from "../../src/features/public/old-site.ts";

const slugs = ["claire-hackney-0884f6", "emma-watson-e0ce96", "alex-strawn-cc56d6", "alex-strawn-0a1b2c"];

test("the old menu pages lead to their new pages", () => {
  assert.deepEqual(oldSiteTarget("/teens"), { to: "/models/teens", permanent: true });
  assert.deepEqual(oldSiteTarget("/Fashion/"), { to: "/models", permanent: true });
  assert.deepEqual(oldSiteTarget("/contact"), { to: "/#contact", permanent: true });
  assert.deepEqual(oldSiteTarget("/join-us"), { to: "/join", permanent: true });
});

test("an old profile leads to the same model", () => {
  assert.deepEqual(oldSiteTarget("/fashion/claire-hackney", slugs), { to: "/models/claire-hackney-0884f6", permanent: true });
});

test("a model not listed, or a shared name, leads to the roster for now", () => {
  assert.deepEqual(oldSiteTarget("/42strong/claire-capek", slugs), { to: "/models", permanent: false });
  assert.deepEqual(oldSiteTarget("/fashion/alex-strawn", slugs), { to: "/models", permanent: false });
});

test("any other address is still not found", () => {
  for (const path of ["/", "/nothing", "/nothing/claire-hackney", "/fashion/a/b", "/constructor"]) assert.equal(oldSiteTarget(path, slugs), null);
});
