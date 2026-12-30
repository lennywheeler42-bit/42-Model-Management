// Which addresses count as staff. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { isStaffEmail } from "../../src/lib/staff-email.ts";

test("agency addresses are staff, in any letter case", () => {
  assert.equal(isStaffEmail("yzza@42modelmanagement.com"), true);
  assert.equal(isStaffEmail("Yzza@42ModelManagement.COM"), true);
});

test("everything else is refused, look-alikes included", () => {
  for (const email of [
    null, undefined, "", "42modelmanagement.com", "@42modelmanagement.com", "a@gmail.com",
    "a@sub.42modelmanagement.com", "a@x42modelmanagement.com", "a@42modelmanagement.com.evil.com",
    "a@42modelmanagement.co", "a@42modelmanagement-com", "a@evil.com@42modelmanagement.com", "a b@42modelmanagement.com",
  ]) assert.equal(isStaffEmail(email), false, String(email));
});
