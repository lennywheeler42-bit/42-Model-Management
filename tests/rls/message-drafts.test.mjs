// Migration 047: messages staff are still writing are kept, privately. Run: npm run test:rls
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { addMember, as, createDatabase, newUser, rejects, rowsAs, users } from "./harness.mjs";

let db;
let packageId;
const people = {};
const su = async (sql, params) => (await db.query(sql, params)).rows;
const save = (user, key, data, pkg = null) => as(db, user, `insert into public.message_drafts (key, package_id, data) values ('${key}', ${pkg ? `'${pkg}'` : "null"}, '${JSON.stringify(data)}')
  on conflict (user_id, key) do update set data = excluded.data, updated_at = now()`);

before(async () => {
  db = await createDatabase();
  people.booker = await addMember(db, newUser("booker"), "booker");
  people.manager = await addMember(db, newUser("manager"), "talent_manager");
  packageId = (await as(db, people.booker, "insert into public.packages (title) values ('Spring campaign') returning id")).rows[0].id;
});

describe("047: message drafts", () => {
  test("a draft is kept per person and replaced as they type", async () => {
    await save(people.booker, `email:${packageId}`, { body: "Hel" }, packageId);
    await save(people.booker, `email:${packageId}`, { body: "Hello" }, packageId);
    await save(people.manager, `email:${packageId}`, { body: "Mine" }, packageId);
    assert.deepEqual(await rowsAs(db, people.booker, "select data from public.message_drafts"), [{ data: { body: "Hello" } }]);
    assert.deepEqual(await rowsAs(db, people.manager, "select data from public.message_drafts"), [{ data: { body: "Mine" } }]);
  });

  test("nobody reads, changes or writes another person's draft, not even the owner", async () => {
    assert.deepEqual(await rowsAs(db, users.owner, "select data from public.message_drafts"), []);
    await as(db, people.manager, `update public.message_drafts set data = '{"body":"Hijacked"}' where user_id = '${people.booker.id}'`);
    await as(db, people.manager, `delete from public.message_drafts where user_id = '${people.booker.id}'`);
    assert.deepEqual((await su("select data from public.message_drafts where user_id = $1", [people.booker.id])), [{ data: { body: "Hello" } }]);
    assert.ok(await rejects(db, people.manager, `insert into public.message_drafts (user_id, key, data) values ('${people.booker.id}', 'send:any', '{}')`));
  });

  test("staff who cannot manage packages, and visitors, have no access", async () => {
    assert.ok(await rejects(db, users.readOnly, "insert into public.message_drafts (key, data) values ('send:any', '{}')"));
    assert.ok(await rejects(db, "anon", "select data from public.message_drafts"));
  });

  test("only known keys and a bounded size are accepted", async () => {
    assert.ok(await rejects(db, people.booker, "insert into public.message_drafts (key, data) values ('other', '{}')"));
    assert.ok(await rejects(db, people.booker, "insert into public.message_drafts (key, data) values ('send:any', '[]')"));
    assert.ok(await rejects(db, people.booker, "insert into public.message_drafts (key, data) values ('send:any', $1)", [JSON.stringify({ body: "x".repeat(40001) })]));
  });

  test("deleting the package deletes everyone's drafts for it", async () => {
    await save(people.booker, "send:any", { body: "Kept" });
    await as(db, people.booker, `delete from public.packages where id = '${packageId}'`);
    assert.deepEqual(await su("select key from public.message_drafts"), [{ key: "send:any" }]);
  });
});
