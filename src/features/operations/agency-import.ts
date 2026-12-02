import Papa from "papaparse";

// Agencies from a CSV file: reading it, matching its columns to ours, and what is saved.
// Pure, so the import page, the API route and the unit tests share it
// (tests/unit/agency-import.test.mts).

export const AGENCY_FIELDS = [
  { key: "name", label: "Agency name", max: 160 },
  { key: "kind", label: "Type", max: 40 },
  { key: "email", label: "Email", max: 200 },
  { key: "billing_email", label: "Billing email", max: 200 },
  { key: "phone", label: "Phone", max: 60 },
  { key: "website", label: "Website", max: 300 },
  { key: "address_1", label: "Address", max: 200 },
  { key: "city", label: "City", max: 100 },
  { key: "state", label: "State", max: 100 },
  { key: "postal_code", label: "Postal code", max: 30 },
  { key: "country", label: "Country", max: 100 },
  { key: "notes", label: "Notes", max: 4000 },
] as const;

export type AgencyField = (typeof AGENCY_FIELDS)[number]["key"];
// One choice per column of the file; null leaves the column out.
export type Mapping = (AgencyField | null)[];
export type AgencyRow = { name: string; kind: string } & Record<Exclude<AgencyField, "name" | "kind">, string | null>;
// Everything that can be filled in later without changing what is already there.
export const FILLABLE = AGENCY_FIELDS.map((field) => field.key).filter((key) => key !== "name" && key !== "kind") as Exclude<AgencyField, "name" | "kind">[];

export const MAX_ROWS = 1000;
export const BATCH = 200;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Excel saves CSV files in several encodings; accents must survive all of them.
export function decodeCsv(bytes: ArrayBuffer) {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (head[0] === 0xfe && head[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// Every line as cells, all the same width. Commas, semicolons and tabs are recognised.
export function parseCsv(text: string) {
  const { data } = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: "greedy" });
  const width = data.reduce((most, row) => Math.max(most, row.length), 0);
  return data.map((row) => Array.from({ length: width }, (_, index) => (row[index] ?? "").trim()));
}

export function splitHeader(lines: string[][], hasHeader: boolean) {
  const width = lines[0]?.length ?? 0;
  const headers = Array.from({ length: width }, (_, index) => (hasHeader && lines[0][index]) || `Column ${index + 1}`);
  return { headers, rows: hasHeader ? lines.slice(1) : lines };
}

const NAMES: Record<AgencyField, string[]> = {
  name: ["agency name", "agency", "name", "company name", "company", "business name", "business", "organization", "organisation", "client", "client name", "account name"],
  kind: ["type", "kind", "category"],
  email: ["email", "e mail", "email address", "agency email", "company email", "contact email", "main email"],
  billing_email: ["billing email", "invoice email", "accounts email", "accounting email"],
  phone: ["phone", "phone number", "telephone", "tel", "mobile", "cell", "office phone", "main phone"],
  website: ["website", "web site", "web", "url", "site", "web address"],
  address_1: ["address", "street", "street address", "address 1", "address line 1", "mailing address"],
  city: ["city", "town"],
  state: ["state", "province", "region", "state province"],
  postal_code: ["postal code", "zip", "zip code", "zipcode", "postcode", "postal"],
  country: ["country"],
  notes: ["notes", "note", "comments", "comment", "description", "remarks"],
};

// A first guess from the column names, which staff then check one by one. Earlier words
// in each list win, so "Agency name" is taken before a plain "Name".
export function guessMapping(headers: string[]): Mapping {
  const words = headers.map((header) => header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  const mapping: Mapping = headers.map(() => null);
  for (const { key } of AGENCY_FIELDS) {
    const at = NAMES[key].map((name) => words.findIndex((word, index) => word === name && mapping[index] === null)).find((index) => index >= 0);
    if (at !== undefined) mapping[at] = key;
  }
  return mapping;
}

// Each field takes one column, so choosing it for another column moves it. Notes can
// take several: they are put together.
export function setColumn(mapping: Mapping, index: number, field: AgencyField | null): Mapping {
  return mapping.map((current, at) => (at === index ? field : field && field !== "notes" && current === field ? null : current));
}

const isEmail = (value: string) => value.length <= 200 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/.test(value);

function cleanWebsite(value: string) {
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(url) ? url : null;
}

export type Identity = { name: string; city: string | null };
const plain = (value: string | null) => (value ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const nameKey = (value: string) => plain(value) || value.trim().toLowerCase();

// The same agency: the same name, and not in two different cities (an agency's offices
// are separate entries).
export function sameAgency(a: Identity, b: Identity) {
  return nameKey(a.name) === nameKey(b.name) && (!plain(a.city) || !plain(b.city) || plain(a.city) === plain(b.city));
}

// What `from` knows that `into` does not.
export function missingFrom(into: Partial<AgencyRow>, from: AgencyRow) {
  return Object.fromEntries(FILLABLE.filter((key) => !into[key] && from[key]).map((key) => [key, from[key]])) as Partial<AgencyRow>;
}

export type Remark = { line: number; text: string };

// The agencies to save, and what staff should know about rows that are left out or
// changed. `kinds` maps a type as written ("Casting") to the one we store.
export function buildAgencies(rows: string[][], headers: string[], mapping: Mapping, kinds: Record<string, string>, firstLine: number) {
  const agencies: AgencyRow[] = [];
  const skipped: Remark[] = [];
  const changed: Remark[] = [];
  let combined = 0;

  for (const [index, cells] of rows.entries()) {
    const line = index + firstLine;
    const get = (field: AgencyField) => { const at = mapping.indexOf(field); return at < 0 ? "" : cells[at] ?? ""; };
    const remark = (text: string) => changed.push({ line, text });
    const name = get("name").replace(/\s+/g, " ");
    if (!name) { skipped.push({ line, text: "No agency name" }); continue; }

    const text = (field: AgencyField) => {
      const { max, label } = AGENCY_FIELDS.find((item) => item.key === field)!;
      const value = field === "name" ? name : get(field);
      if (value.length > max) remark(`${name.slice(0, 60)}: ${label.toLowerCase()} is too long and is shortened`);
      return value.slice(0, max) || null;
    };
    // A cell can hold several addresses: the first good one is the agency's.
    const email = (field: "email" | "billing_email") => {
      const value = get(field);
      const good = value.split(/[\s,;|]+/).map((part) => part.replace(/^<|>$/g, "")).filter(isEmail);
      if (value && !good.length) remark(`${name}: "${value.slice(0, 60)}" is not an email address and is left out`);
      if (good.length > 1) remark(`${name}: only the first address, ${good[0]}, is used`);
      return good[0] ?? null;
    };
    const site = get("website");
    const website = site ? cleanWebsite(site) : null;
    if (site && (!website || website.length > 300)) remark(`${name}: "${site.slice(0, 60)}" is not a website address and is left out`);

    const noted = mapping.flatMap((field, at) => (field === "notes" && cells[at] ? [{ header: headers[at], value: cells[at] }] : []));
    const notes = (mapping.filter((field) => field === "notes").length > 1 ? noted.map((item) => `${item.header}: ${item.value}`) : noted.map((item) => item.value)).join("\n");
    if (notes.length > 4000) remark(`${name}: notes are too long and are shortened`);

    const row: AgencyRow = {
      name: text("name")!, kind: kinds[plain(get("kind"))] ?? "agency", email: email("email"), billing_email: email("billing_email"), phone: text("phone"),
      website: website && website.length <= 300 ? website : null, address_1: text("address_1"), city: text("city"), state: text("state"), postal_code: text("postal_code"), country: text("country"),
      notes: notes.slice(0, 4000) || null,
    };
    const earlier = agencies.find((item) => sameAgency(item, row));
    if (earlier) { Object.assign(earlier, missingFrom(earlier, row)); combined += 1; } else agencies.push(row);
  }
  return { agencies, skipped, changed, combined };
}
