"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Mail, RotateCcw, Save, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextareaField, TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";
import { useMutation } from "@/lib/use-mutation";
import { MAX_RECIPIENTS, composeSubject, composeText, expiryLabel, parseAddresses, plainBody, subjectFor, type EmailTemplate } from "./email";
import { restoreEmail, type Draft, type EmailDraft } from "./drafts";
import { DraftNote } from "./DraftNote";
import type { Agency, PackageEmailRow, PackageOption } from "./queries";
import { startingDraft, useDraft } from "./use-draft";

type Unsent = { to: string; name: string | null; href: string };
type SendResult = { sent: number; failed: string[]; drafts: Unsent[]; configured: boolean };

const DAYS = [{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }];
const untilLabel = (days: string) => expiryLabel(new Date(Date.now() + Number(days) * 86400000).toISOString());

// Writes and sends the email for a package, to agencies or to addresses typed by hand
// (owner, 2026-12-02: no clients or contacts here). Used on the package page (package
// fixed) and from an agency's page (agency chosen). Staff write a subject and a message
// in plain words; the greeting, their private link, the date it ends, the sender's name
// and the no-reply note are added when it is sent. The wording starts from the saved
// template and can be changed for this email, or saved for the next ones. Everything
// typed is kept as a private draft (useDraft), so leaving the page loses nothing.
export function PackageEmailForm({ packages, agencies, preselected, template, draft, mailReady, senderName, contactEmail, before }: {
  packages: PackageOption[]; agencies: Agency[]; preselected?: string; template: EmailTemplate; draft: Draft; mailReady: boolean; senderName: string;
  // Where replies should go: the site's own mailbox is not read.
  contactEmail: string;
  // Runs before sending, e.g. to save the package; sending stops if it returns false.
  before?: () => Promise<boolean>;
}) {
  const toast = useToast();
  const { run, pending } = useMutation();
  const withAddress = agencies.filter((agency) => agency.email);
  const start: EmailDraft = {
    package_id: packages.length === 1 ? packages[0].id : "", subject: null, body: null, mode: withAddress.length ? "agency" : "custom",
    agency_ids: withAddress.some((agency) => agency.id === preselected) ? [preselected!] : [], extra: "", days: "30",
  };
  const restored = (data: unknown) => restoreEmail(data, start, { packages: packages.map((item) => item.id), agencies: withAddress.map((agency) => agency.id) });
  const [initial] = useState(() => restored(startingDraft(draft)));
  const [packageId, setPackageId] = useState(initial.package_id);
  const [mode, setMode] = useState(initial.mode);
  const [agencyIds, setAgencyIds] = useState(initial.agency_ids);
  const [extra, setExtra] = useState(initial.extra);
  // What staff typed; until they type, the subject and message follow the template
  // (and the subject follows the package chosen).
  const [typedSubject, setTypedSubject] = useState(initial.subject);
  const [typedBody, setTypedBody] = useState(initial.body);
  const [days, setDays] = useState<string>(initial.days);
  // The preview's end date, worked out when the preview is opened or the days change.
  const [previewUntil, setPreviewUntil] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Unsent[]>([]);

  const current = { package_id: packageId, subject: typedSubject, body: typedBody, mode, agency_ids: agencyIds, extra, days };
  const draftState = useDraft(draft, JSON.stringify(current) === JSON.stringify(start) ? null : current, (data) => {
    const back = restored(data);
    setPackageId(back.package_id); setTypedSubject(back.subject); setTypedBody(back.body); setMode(back.mode); setAgencyIds(back.agency_ids); setExtra(back.extra); setDays(back.days);
  });

  const chosen = agencyIds.flatMap((id) => withAddress.find((agency) => agency.id === id) ?? []);
  const unreachable = agencies.filter((agency) => !agency.email);
  const pkg = packages.find((item) => item.id === packageId) ?? null;
  const typed = parseAddresses(extra);
  // Only what the chosen option shows is sent.
  const recipients = mode === "agency" ? chosen.map((agency) => ({ email: agency.email!, name: agency.name })) : typed.valid.map((email) => ({ email, name: "" }));
  const invalid = mode === "custom" ? typed.invalid : [];
  const count = new Set(recipients.map((item) => item.email.toLowerCase())).size;
  const templateSubject = subjectFor(template.subject, pkg?.title);
  const templateBody = plainBody(template.body);
  const subject = typedSubject ?? templateSubject;
  const body = typedBody ?? templateBody;
  const changed = subject !== templateSubject || body !== templateBody;
  const greetingName = recipients[0]?.name || null;

  async function send() {
    if (!pkg) { toast.error("Choose a package first."); return; }
    if (invalid.length) { toast.error(`Check ${invalid.length === 1 ? "this address" : "these addresses"}: ${invalid.join(", ")}`); return; }
    if (!count) { toast.error(mode === "agency" ? "Choose an agency first." : "Type an email address first."); return; }
    if (count > MAX_RECIPIENTS) { toast.error(`Send to ${MAX_RECIPIENTS} addresses at most at a time.`); return; }
    if (before && !(await before())) return;
    const result = await run<SendResult>(`/api/dashboard/packages/${pkg.id}/email`, { body: { recipients, subject, body, days: Number(days) } });
    if (!result) return;
    if (result.failed.length) toast.error(`Could not be sent to ${result.failed.join(", ")}. Check the address and try again.`);
    if (result.sent) toast.success(`Email sent to ${result.sent} ${result.sent === 1 ? "address" : "addresses"}`);
    setDrafts(result.drafts);
    if (result.drafts.length === 1) window.location.assign(result.drafts[0].href);
    if (result.sent || result.drafts.length) { if (mode === "agency") setAgencyIds([]); else setExtra(""); }
  }

  async function saveTemplate() {
    const saved = await run("/api/dashboard/packages/email-template", { method: "PUT", body: { subject, body, package_title: pkg?.title ?? "" }, success: "Saved as the standard wording for new emails" });
    // The saved wording is now the template: stop treating it as typed over.
    if (saved) { setTypedSubject(null); setTypedBody(null); }
  }

  return <div className="space-y-4 text-sm">
    {packages.length !== 1 && <SelectField label="Package" name="package" value={packageId} onChange={setPackageId} placeholder="Choose a package"
      options={packages.map((item) => ({ value: item.id, label: `${item.title} (${item.talent} talent)` }))}
      hint={packages.length ? undefined : "There are no packages yet. Create one under Packages first."} />}
    {pkg && pkg.talent === 0 && <p className="rounded-md border border-[#ecd9b6] bg-[#fbf5e9] px-3 py-2 text-xs text-[#94692c]">This package has no talent yet. Add talent before emailing it.</p>}

    <fieldset>
      <legend className="text-[10px] font-800 uppercase tracking-[.14em] text-[#6f716b]">Send to</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">{([["agency", "An agency"], ["custom", "Custom email"]] as const).map(([value, label]) => <label key={value}
        className={`flex cursor-pointer items-center gap-2 rounded-md border bg-white px-3 py-2.5 text-xs font-700 ${mode === value ? "border-[#20211f]" : "border-[#e7e7e3] hover:border-[#cfcfc8]"}`}>
        <input type="radio" name="send_to" value={value} checked={mode === value} onChange={() => setMode(value)} className="h-4 w-4 shrink-0 accent-[#20211f]" />{label}
      </label>)}</div>
      {mode === "agency" ? <>
        {chosen.length > 0 && <ul className="mt-3 space-y-1.5">{chosen.map((agency) => <li key={agency.id} className="flex items-center gap-2 rounded-md border border-[#e7e7e3] bg-white px-3 py-2">
          <span className="min-w-0 flex-1"><span className="block font-700">{agency.name}</span><span className="block break-all text-xs text-[#6b6d66]">{agency.email}</span></span>
          <button type="button" aria-label={`Remove ${agency.name}`} title="Remove" onClick={() => setAgencyIds(agencyIds.filter((id) => id !== agency.id))} className="rounded border border-[#e7e7e3] p-1.5 text-[#5f615b] hover:border-[#20211f] hover:text-[#20211f]"><X size={13} aria-hidden /></button>
        </li>)}</ul>}
        <SelectField label={chosen.length ? "Add another agency" : "Agency"} name="agency" className="mt-3" value="" onChange={(id) => { if (id) setAgencyIds([...agencyIds, id]); }} disabled={!withAddress.length}
          placeholder={withAddress.length ? "Choose an agency" : agencies.length ? "No agency has an email address yet" : "No agencies yet"}
          options={withAddress.filter((agency) => !agencyIds.includes(agency.id)).map((agency) => ({ value: agency.id, label: agency.name }))} />
        {!agencies.length && <p className="mt-2 text-xs text-[#6b6d66]"><Link href="/dashboard/companies" className="font-700 underline underline-offset-2">Add your first agency</Link> with its email address, then choose it here.</p>}
        {unreachable.length > 0 && <p className="mt-2 text-xs text-[#6b6d66]">Not listed, because there is no email address for them: {unreachable.slice(0, 5).map((agency, index) => <span key={agency.id}>{index > 0 && ", "}<Link href={`/dashboard/companies/${agency.id}`} className="underline underline-offset-2">{agency.name}</Link></span>)}{unreachable.length > 5 && ` and ${unreachable.length - 5} more`}.</p>}
      </> : <TextareaField label="Type the email address" name="extra" className="mt-3" rows={2} value={extra} onChange={setExtra} placeholder="name@example.com"
        hint={`Any address you like. For several, separate them with commas, spaces or new lines (up to ${MAX_RECIPIENTS}).`} />}
      <p className={`mt-2 text-xs ${invalid.length ? "text-[#b3261e]" : "text-[#6b6d66]"}`} role="status">{invalid.length
        ? `Check ${invalid.length === 1 ? "this address" : "these addresses"}: ${invalid.join(", ")}`
        : count > 1 ? `${count} emails, each with its own private link. Nobody sees the other addresses.` : count ? "One email with its own private link." : ""}</p>
    </fieldset>

    <TextField label="Subject" name="subject" value={subject} onChange={setTypedSubject} />
    <TextareaField label="Message" name="body" rows={7} value={body} onChange={setTypedBody}
      hint="Write it as you would to one person. The greeting, their private link, the date it ends and your name are added for you. Press Preview to see the whole email." />
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="ghost" onClick={() => setPreviewUntil((current) => (current ? null : untilLabel(days)))}>{previewUntil ? "Hide preview" : "Preview"}</Button>
      <Button size="sm" variant="ghost" icon={<Save size={13} aria-hidden />} disabled={pending || !changed || !subject.trim() || !body.trim()} onClick={saveTemplate}>Save as standard wording</Button>
      <Button size="sm" variant="ghost" icon={<RotateCcw size={13} aria-hidden />} disabled={!changed} onClick={() => { setTypedSubject(null); setTypedBody(null); }}>Back to standard wording</Button>
    </div>
    <DraftNote state={draftState} />
    {previewUntil && <div className="rounded-md border border-[#e7e7e3] bg-[#fafaf8] p-3" aria-label="Email preview">
      <p className="text-[10px] font-800 uppercase tracking-[.14em] text-[#6f716b]">What {greetingName ?? "they"} {greetingName ? "receives" : "receive"}</p>
      <p className="mt-2 text-xs font-700">{composeSubject(subject) || "(no subject)"}</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-[#3d3f3a]">{composeText({ name: greetingName, body, link: "(their private link)", expires: previewUntil, sender: senderName, noReplyContact: mailReady ? contactEmail : null })}</p>
    </div>}

    <div className="flex flex-wrap items-end gap-2">
      <SelectField label="Link valid for" name="days" value={days} onChange={(value) => { setDays(value); setPreviewUntil((current) => (current ? untilLabel(value) : null)); }} options={DAYS} />
      <Button icon={<Mail size={14} aria-hidden />} disabled={pending || !pkg || pkg.talent === 0 || !subject.trim() || !body.trim()} onClick={send}>
        {pending ? "Sending…" : mailReady ? `Send email${count > 1 ? ` to ${count}` : ""}` : "Open in my email app"}
      </Button>
    </div>
    <p className="text-[11px] leading-5 text-[#6b6d66]">{mailReady
      ? `Sent from 42 Model Management's no-reply address. The email tells people to write to ${contactEmail}, and a reply goes there too.`
      : "This site is not connected to a mailbox yet, so the message opens in your own email app, ready to send. Each address still gets a private link of its own."}</p>

    {drafts.length > 0 && <div className="rounded-md border border-[#b7cdb9] bg-[#f3f8f3] p-3">
      <p className="text-xs font-700 text-[#3f6b45]">{drafts.length === 1 ? "Your email app should open with the message." : "Open each message in your email app and press send."} For security the links are not shown again.</p>
      <ul className="mt-2 space-y-1">{drafts.map((draft) => <li key={draft.to}><a href={draft.href} className="inline-flex items-center gap-1.5 text-xs font-700 underline underline-offset-2"><ExternalLink size={12} aria-hidden />Open the email to {draft.name ?? draft.to}</a></li>)}</ul>
    </div>}
  </div>;
}

const STATUS: Record<PackageEmailRow["status"], { label: string; tone: "public" | "draft" | "danger" | "review" }> = {
  sent: { label: "Sent", tone: "public" },
  manual: { label: "Email app", tone: "draft" },
  queued: { label: "Not sent", tone: "review" },
  failed: { label: "Failed", tone: "danger" },
};

// Who the package was emailed to, whether they opened it, and a way to stop one link.
export function PackageEmailLog({ packageId, emails, now }: { packageId: string; emails: PackageEmailRow[]; now: number }) {
  const { run, pending } = useMutation();
  if (!emails.length) return <p className="text-sm text-[#6b6d66]">Nobody has been emailed this package yet.</p>;
  return <ul className="divide-y divide-[#f3f3f0] text-sm">{emails.map((email) => {
    const expired = Date.parse(email.expires_at) < now;
    const live = !email.revoked_at && !expired;
    return <li key={email.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-700">{email.to_name ?? email.to_email}</p>
        <p className="break-all text-xs text-[#6b6d66]">{email.to_name ? `${email.to_email} · ` : ""}{formatDateTime(email.created_at)}</p>
        <p className="text-xs text-[#6b6d66]">{email.view_count ? `Opened ${email.view_count} time${email.view_count === 1 ? "" : "s"}${email.last_viewed_at ? `, last ${formatDateTime(email.last_viewed_at)}` : ""}` : "Not opened yet"}</p>
      </div>
      <Badge tone={STATUS[email.status].tone}>{STATUS[email.status].label}</Badge>
      {email.status !== "failed" && (email.revoked_at ? <Badge tone="internal">Link stopped</Badge> : expired ? <Badge tone="inactive">Link expired</Badge> : null)}
      {live && <Button size="sm" variant="ghost" disabled={pending} onClick={() => window.confirm(`Stop the link sent to ${email.to_name ?? email.to_email}?`) && run(`/api/dashboard/packages/${packageId}/email/${email.id}`, { method: "DELETE", success: "Link stopped" })}>Stop link</Button>}
    </li>;
  })}</ul>;
}
