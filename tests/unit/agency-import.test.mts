// Agencies from a CSV file. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAgencies, decodeCsv, guessMapping, missingFrom, parseCsv, sameAgency, setColumn, splitHeader, type Mapping } from "../../src/features/operations/agency-import.ts";

const KINDS = { agency: "agency", casting: "casting", client: "client" };
const build = (csv: string, mapping?: Mapping) => {
  const { headers, rows } = splitHeader(parseCsv(csv), true);
  return buildAgencies(rows, headers, mapping ?? guessMapping(headers), KINDS, 2);
};

test("commas, semicolons, tabs, quotes, blank lines and short rows are all read", () => {
  assert.deepEqual(parseCsv('﻿Name,City\r\n"Smith, Jones & Co","New ""York"""\r\n\r\nShort\r\n'), [["Name", "City"], ["Smith, Jones & Co", 'New "York"'], ["Short", ""]]);
  assert.deepEqual(parseCsv("Name;City\nAcme;Dallas"), [["Name", "City"], ["Acme", "Dallas"]]);
  assert.deepEqual(parseCsv("Name\tCity\nAcme\tDallas"), [["Name", "City"], ["Acme", "Dallas"]]);
  assert.deepEqual(parseCsv(""), []);
});

test("accents survive whichever way Excel saved the file", () => {
  const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  assert.equal(decodeCsv(buffer(new TextEncoder().encode("Agência"))), "Agência");
  assert.equal(decodeCsv(buffer(Uint8Array.from([0x41, 0x67, 0xea, 0x6e]))), "Agên");
  assert.equal(decodeCsv(buffer(new Uint8Array([0xff, 0xfe, ...Buffer.from("Agên", "utf16le")]))), "Agên");
  assert.equal(decodeCsv(new ArrayBuffer(0)), "");
});

test("a file without column names still has columns to choose from", () => {
  const lines = parseCsv("Acme,Dallas\nBeta,Austin");
  assert.deepEqual(splitHeader(lines, false), { headers: ["Column 1", "Column 2"], rows: lines });
  assert.deepEqual(splitHeader(parseCsv("Name,\nAcme,x"), true).headers, ["Name", "Column 2"]);
});

test("columns are guessed from their names, and unknown ones are left out", () => {
  assert.deepEqual(guessMapping(["Name", "Agency Name", "E-mail", "Phone #", "ZIP Code", "Favourite colour", "Web_Site"]), [null, "name", "email", "phone", "postal_code", null, "website"]);
  assert.deepEqual(guessMapping(["Company", "Email", "Email"]), ["name", "email", null]);
});

test("choosing a field for another column moves it; notes can take several columns", () => {
  assert.deepEqual(setColumn(["name", null, "email"], 1, "name"), [null, "name", "email"]);
  assert.deepEqual(setColumn(["name", "notes", null], 2, "notes"), ["name", "notes", "notes"]);
  assert.deepEqual(setColumn(["name", "email"], 1, null), ["name", null]);
});

test("rows become agencies: addresses and websites are tidied, and nothing is dropped in silence", () => {
  const { agencies, skipped, changed } = build([
    "Agency,Type,Email,Website,City",
    "Acme  Models,Casting,hello@acme.test; second@acme.test,acme.test,Dallas",
    "Beta,Something,not an address,nonsense,",
    ",Agency,x@y.test,,",
  ].join("\n"));
  assert.deepEqual(agencies.map(({ name, kind, email, website, city }) => ({ name, kind, email, website, city })), [
    { name: "Acme Models", kind: "casting", email: "hello@acme.test", website: "https://acme.test", city: "Dallas" },
    { name: "Beta", kind: "agency", email: null, website: null, city: null },
  ]);
  assert.deepEqual(skipped, [{ line: 4, text: "No agency name" }]);
  assert.deepEqual(changed.map((item) => item.line), [2, 3, 3]);
});

test("several columns sent to notes keep their names", () => {
  const { agencies } = build("Agency,Contact,Region\nAcme,Casey,South", ["name", "notes", "notes"]);
  assert.equal(agencies[0].notes, "Contact: Casey\nRegion: South");
  assert.equal(build("Agency,Contact\nAcme,Casey", ["name", "notes"]).agencies[0].notes, "Casey");
});

test("an agency listed twice is saved once, with what either row knows; offices in other cities stay apart", () => {
  const { agencies, combined } = build("Agency,Email,City\nAcme,,Dallas\nACME.,hi@acme.test,\nAcme,ny@acme.test,New York");
  assert.deepEqual(agencies.map((item) => [item.name, item.email, item.city]), [["Acme", "hi@acme.test", "Dallas"], ["Acme", "ny@acme.test", "New York"]]);
  assert.equal(combined, 1);
  assert.ok(sameAgency({ name: "Élan", city: null }, { name: "elan", city: "Paris" }));
  assert.ok(!sameAgency({ name: "モデル", city: null }, { name: "東京", city: null }), "names without Latin letters are compared as written");
});

test("filling in what is missing never changes what is there", () => {
  const [row] = build("Agency,Email,Phone\nAcme,new@acme.test,123").agencies;
  assert.deepEqual(missingFrom({ email: "old@acme.test", phone: null }, row), { phone: "123" });
});
