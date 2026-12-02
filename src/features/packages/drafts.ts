import { z } from "zod";

// Messages staff are still writing (migration 047). Pure, so the pages, the API route,
// the form and the unit tests share it.

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const DRAFT_KEY = new RegExp(`^(?:(?:message|email):${UUID}|send:(?:${UUID}|any))$`);

export const messageKey = (packageId: string) => `message:${packageId}`;
export const emailKey = (packageId: string) => `email:${packageId}`;
export const sendKey = (agencyId: string | null) => `send:${agencyId ?? "any"}`;

// The package a draft belongs to; drafts of the "Email a package" page have none.
export const draftPackage = (key: string) => (key.startsWith("send:") ? null : key.slice(key.indexOf(":") + 1));

// A draft as a page hands it to its form. `owner` keeps two people who use the same
// browser tab apart.
export type Draft = { owner: string; key: string; data: unknown; savedAt: string | null };

// Text the server had not confirmed when the page closed (offline, a crash, an instant
// reload) waits in the browser as {at, data}. It counts unless the server's is newer.
export function newerUnsent(stored: string | null, savedAt: string | null): { data: unknown } | null {
  try {
    const { at, data } = JSON.parse(stored ?? "null") ?? {};
    return typeof at === "number" && (!savedAt || at > Date.parse(savedAt)) ? { data } : null;
  } catch {
    return null;
  }
}

// The message shown with a package. `base` is the saved message it was typed over: if
// someone has saved another one since, the draft is out of date and is not used.
const messageDraft = z.object({ base: z.string(), message: z.string() });

export function restoreMessage(data: unknown, saved: string) {
  const draft = messageDraft.safeParse(data);
  return draft.success && draft.data.base === saved ? draft.data.message : saved;
}

// The email. `subject` and `body` are null until typed over.
const emailDraft = z.object({
  package_id: z.string().catch(""),
  subject: z.string().nullable().catch(null),
  body: z.string().nullable().catch(null),
  mode: z.enum(["agency", "custom"]),
  agency_ids: z.array(z.string()).catch([]),
  extra: z.string().catch(""),
  days: z.enum(["7", "14", "30", "90"]).catch("30"),
});
export type EmailDraft = z.infer<typeof emailDraft>;

// What the form starts with: the draft, less anything that no longer exists.
export function restoreEmail(data: unknown, start: EmailDraft, known: { packages: string[]; agencies: string[] }): EmailDraft {
  const draft = emailDraft.safeParse(data);
  if (!draft.success) return start;
  return {
    ...draft.data,
    package_id: known.packages.includes(draft.data.package_id) ? draft.data.package_id : start.package_id,
    agency_ids: [...new Set(draft.data.agency_ids)].filter((id) => known.agencies.includes(id)),
  };
}
