// Messages staff are still writing: what a form starts with. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAFT_KEY, draftPackage, emailKey, messageKey, newerUnsent, restoreEmail, restoreMessage, sendKey, type EmailDraft } from "../../src/features/packages/drafts.ts";

const ID = "42d2cd10-a928-4233-bb91-f9917d9e4a23";
const start: EmailDraft = { package_id: ID, subject: null, body: null, mode: "agency", agency_ids: [], extra: "", days: "30" };
const known = { packages: [ID], agencies: ["a", "b"] };

test("keys name a package or the send page, and nothing else is accepted", () => {
  for (const key of [messageKey(ID), emailKey(ID), sendKey(ID), sendKey(null)]) assert.match(key, DRAFT_KEY);
  for (const key of ["", "other:any", "email:any", `email:${ID}x`, "send:", `x email:${ID}`]) assert.doesNotMatch(key, DRAFT_KEY);
  assert.equal(draftPackage(emailKey(ID)), ID);
  assert.equal(draftPackage(sendKey(ID)), null, "the send page's draft is about an agency");
});

test("a message typed over the saved one comes back, unless someone has saved another since", () => {
  assert.equal(restoreMessage({ base: "Old", message: "New words" }, "Old"), "New words");
  assert.equal(restoreMessage({ base: "Old", message: "New words" }, "A colleague's"), "A colleague's");
  assert.equal(restoreMessage(null, "Old"), "Old");
  assert.equal(restoreMessage({ message: 4 }, "Old"), "Old");
});

test("an email comes back as it was left, less anything that no longer exists", () => {
  const draft: EmailDraft = { package_id: "gone", subject: "Hello", body: "Text", mode: "custom", agency_ids: ["b", "gone", "b"], extra: "a@x.test", days: "14" };
  assert.deepEqual(restoreEmail(draft, start, known), { ...draft, package_id: ID, agency_ids: ["b"] });
  assert.deepEqual(restoreEmail(null, start, known), start);
  assert.deepEqual(restoreEmail({ mode: "agency", days: "999" }, start, known), start, "a damaged draft falls back field by field");
});

test("text the server had not confirmed comes back, unless the server's is newer", () => {
  const at = Date.parse("2026-12-02T10:00:00Z");
  const stored = JSON.stringify({ at, data: { body: "Last words" } });
  assert.deepEqual(newerUnsent(stored, null), { data: { body: "Last words" } });
  assert.deepEqual(newerUnsent(stored, "2026-12-02T09:59:59Z"), { data: { body: "Last words" } });
  assert.equal(newerUnsent(stored, "2026-12-02T10:00:01Z"), null);
  assert.deepEqual(newerUnsent(JSON.stringify({ at, data: null }), null), { data: null }, "text that was cleared stays cleared");
  for (const bad of [null, "", "{", "null", "{}"]) assert.equal(newerUnsent(bad, null), null);
});
