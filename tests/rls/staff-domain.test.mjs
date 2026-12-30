// Migration 048: staff access only for @42modelmanagement.com. Run: npm run test:rls
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addMember, as, createDatabase, ids, newUser, rejects, rowsAs, users } from "./harness.mjs";

const migration = readFileSync(join(import.meta.dirname, "..", "..", "supabase", "migrations", "048_staff_email_domain.sql"), "utf8");
const add = (email, role = "booker", status = "active") =>
  `insert into public.agency_members (email, role, status) values ('${email}', '${role}', '${status}')`;
const permissions = async (db, user) => (await as(db, user, "select public.current_permissions() as p")).rows[0].p;

describe("staff email domain", () => {
  let db;
  before(async () => { db = await createDatabase(); });

  test("agency accounts keep their access", async () => {
    assert.ok((await permissions(db, users.owner)).includes("team.manage"));
    assert.ok((await rowsAs(db, users.owner, "select id from public.talent")).length >= 2);
  });

  test("other domains and look-alikes cannot be approved, not even by the owner or in SQL", async () => {
    for (const email of ["a@gmail.com", "a@sub.42modelmanagement.com", "a@x42modelmanagement.com", "a@42modelmanagement.com.evil.com",
      "a@42modelmanagementxcom", "a@evil.com@42modelmanagement.com"]) {
      assert.ok(await rejects(db, users.owner, add(email)), email);
      await assert.rejects(db.query(add(email)), /42modelmanagement/, email);
    }
    assert.ok(await rejects(db, users.owner, `update public.agency_members set email = 'a@gmail.com' where email = '${users.readOnly.email}'`));
  });

  test("an account whose email leaves the domain loses access at once", async () => {
    const user = await addMember(db, newUser("leaver"), "administrator");
    assert.ok((await permissions(db, user)).length > 0);
    await db.query("update auth.users set email = 'leaver@gmail.com' where id = $1", [user.id]);
    // The token may still claim the old address; the account decides.
    assert.deepEqual(await permissions(db, user), []);
    assert.deepEqual(await rowsAs(db, user, "select id from public.talent_private_details"), []);
    assert.equal((await as(db, user, "select public.is_active_agency_member() as ok")).rows[0].ok, false);
  });

  test("an unconfirmed agency address has no access", async () => {
    const user = await addMember(db, newUser("unconfirmed-later"), "booker");
    await db.query("update auth.users set email_confirmed_at = null where id = $1", [user.id]);
    assert.deepEqual(await permissions(db, user), []);
  });

  test("talent keep signing in to the portal with their own email", async () => {
    const talent = { ...newUser("talent"), email: "talent@gmail.com" };
    await addMember(db, talent, "talent", ids.draftTalent);
    assert.equal((await as(db, talent, "select public.current_agency_role() as r")).rows[0].r, "talent");
    assert.equal((await as(db, talent, "select public.current_talent_id() as t")).rows[0].t, ids.draftTalent);
    assert.ok(await rejects(db, users.owner, "update public.agency_members set role = 'booker' where email = 'talent@gmail.com'"));
  });
});

describe("applying migration 048", () => {
  test("refuses while the only owner is on another domain, and changes nothing", async () => {
    const db = await createDatabase({ upto: 47 });
    await db.query("update auth.users set email = 'owner@gmail.com' where id = $1", [ids.owner]);
    await assert.rejects(db.exec(`begin; ${migration} commit;`), /avoid lockout/);
    await db.exec("rollback");
    assert.ok((await permissions(db, users.owner)).includes("team.manage"));
  });

  test("with an owner on the domain, the old address is suspended", async () => {
    const db = await createDatabase({ upto: 47 });
    const old = await addMember(db, { ...newUser("old"), email: "old.owner@gmail.com" }, "owner");
    assert.ok((await permissions(db, old)).includes("team.manage"));
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await permissions(db, old), []);
    assert.equal((await db.query("select status from public.agency_members where email = 'old.owner@gmail.com'")).rows[0].status, "suspended");
    assert.ok((await permissions(db, users.owner)).includes("team.manage"));
  });
});
