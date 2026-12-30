// Migration 049: each board a talent is on can show a photo of its own.
// Run: npm run test:rls
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { as, createDatabase, ids, rejects, rowsAs, users } from "./harness.mjs";

let db;
let boys, other, fitnessPhoto, privatePhoto, draftPhoto;
const su = async (sql, params) => (await db.query(sql, params)).rows;
const choose = (user, board, photo, talent = ids.publishedTalent) =>
  as(db, user, "select public.set_board_photo($1, $2, $3) as saved", [talent, board, photo]).then((result) => result.rows[0].saved);
const website = async () => (await rowsAs(db, "anon", "select primary_image_path, boards from public.public_talents_view where id = $1", [ids.publishedTalent]))[0];
const imageOn = async (board) => (await website()).boards.find((item) => item.id === board).image_path;

before(async () => {
  db = await createDatabase();
  boys = (await su("select id from public.boards where slug = 'teens-boys'"))[0].id;
  other = (await su("select id from public.public_boards_view where id <> $1 order by path limit 1", [boys]))[0].id;
  await su("insert into public.talent_board_assignments (talent_id, board_id) values ($1, $2)", [ids.publishedTalent, other]);
  const add = async (talent, path, isPublic) => (await su(`insert into public.talent_photos (talent_id, storage_path, storage_bucket, "public", public_storage_path, display_order)
    values ($1, $2, 'model-photos', $3, $4, 9) returning id`, [talent, path, isPublic, isPublic ? path : null]))[0].id;
  fitnessPhoto = await add(ids.publishedTalent, "fitnessPhoto.jpg", true);
  privatePhoto = await add(ids.publishedTalent, "private.jpg", false);
  draftPhoto = await add(ids.draftTalent, "other.jpg", true);
});

describe("a photo for each board", () => {
  test("changing one board leaves the other board and the profile picture alone", async () => {
    const main = (await website()).primary_image_path;
    assert.equal(await imageOn(other), null, "no choice yet: the board uses the profile picture");
    assert.equal(await choose(users.talentManager, other, fitnessPhoto), true);
    assert.equal(await imageOn(other), "fitnessPhoto.jpg");
    assert.equal(await imageOn(boys), null);
    assert.equal((await website()).primary_image_path, main);
  });

  test("clearing the choice goes back to the profile picture", async () => {
    await choose(users.talentManager, other, null);
    assert.equal(await imageOn(other), null);
  });

  test("a photo that is not on the website is never shown, to staff reading the view either", async () => {
    await choose(users.talentManager, other, privatePhoto);
    assert.equal(await imageOn(other), null);
    const [row] = await rowsAs(db, users.owner, "select boards from public.public_talents_view where id = $1", [ids.publishedTalent]);
    assert.equal(row.boards.find((item) => item.id === other).image_path, null);
  });

  test("creative staff may choose; read-only staff and visitors may not", async () => {
    assert.equal(await choose(users.creative, other, fitnessPhoto), true);
    assert.equal(await rejects(db, users.readOnly, "select public.set_board_photo($1, $2, null)", [ids.publishedTalent, other]), true);
    assert.equal(await rejects(db, "anon", "select public.set_board_photo($1, $2, null)", [ids.publishedTalent, other]), true);
    assert.equal(await imageOn(other), "fitnessPhoto.jpg");
  });

  test("another talent's photo is refused, and a board they are not on saves nothing", async () => {
    assert.equal(await rejects(db, users.owner, "select public.set_board_photo($1, $2, $3)", [ids.publishedTalent, other, draftPhoto]), true);
    assert.equal(await rejects(db, users.owner, "update public.talent_board_assignments set photo_id = $3 where talent_id = $1 and board_id = $2", [ids.publishedTalent, other, draftPhoto]), true);
    assert.equal(await choose(users.owner, other, draftPhoto, ids.draftTalent), false);
  });

  test("deleting the photo keeps the talent on the board", async () => {
    await su("delete from public.talent_photos where id = $1", [fitnessPhoto]);
    assert.equal(await imageOn(other), null);
  });
});
