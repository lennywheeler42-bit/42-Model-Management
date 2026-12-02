"use client";

import { useMemo, useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/Field";
import { Card } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useMutation } from "@/lib/use-mutation";
import { AGENCY_FIELDS, BATCH, MAX_FILE_BYTES, MAX_ROWS, buildAgencies, decodeCsv, guessMapping, parseCsv, setColumn, splitHeader, type AgencyField, type Mapping, type Remark } from "../agency-import";
import { COMPANY_KINDS, LABELS } from "../schemas";

const KINDS: Record<string, string> = Object.fromEntries(COMPANY_KINDS.flatMap((kind) => [[kind, kind], [LABELS.company[kind].toLowerCase(), kind]]));
const selectClass = "w-full rounded-md border bg-white px-3 py-2.5 text-sm outline-none focus:border-[#a4502f]";
const headClass = "px-4 py-3 text-[9px] font-800 uppercase tracking-[.14em] text-[#6b6d66]";
const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;

type Result = { created: number; filled: number; unchanged: number };

// Choose a file, say where each column goes, check the result, import.
export function AgencyImport() {
  const toast = useToast();
  const { run, pending } = useMutation();
  const input = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const [file, setFile] = useState<{ name: string; lines: string[][] } | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<Mapping>([]);
  const [existing, setExisting] = useState<"skip" | "fill">("skip");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<(Result & { complete: boolean }) | null>(null);

  const { headers, rows } = useMemo(() => splitHeader(file?.lines ?? [], hasHeader), [file, hasHeader]);
  const named = mapping.includes("name");
  const built = useMemo(() => (named ? buildAgencies(rows, headers, mapping, KINDS, hasHeader ? 2 : 1) : null), [named, rows, headers, mapping, hasHeader]);
  const shownFields = AGENCY_FIELDS.filter((field) => mapping.includes(field.key));

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    if (/\.(xlsx?|numbers|ods)$/i.test(chosen.name)) { toast.error("That is a spreadsheet, not a CSV file. In Excel, Numbers or Google Sheets, save or download it as CSV, then choose that file."); return; }
    if (chosen.size > MAX_FILE_BYTES) { toast.error("That file is larger than 5 MB. Split the list into smaller files."); return; }
    const lines = parseCsv(decodeCsv(await chosen.arrayBuffer()));
    if (!lines.length) { toast.error("That file is empty."); return; }
    if (lines.length > MAX_ROWS + 1) { toast.error(`That file has ${lines.length} rows. Import up to ${MAX_ROWS} at a time.`); return; }
    const guess = guessMapping(splitHeader(lines, true).headers);
    // A first line with none of the usual names is most likely an agency already.
    const header = guess.some(Boolean);
    setFile({ name: chosen.name, lines });
    setHasHeader(header);
    setMapping(guess);
    setResult(null);
  }

  async function importAll() {
    if (!built?.agencies.length) return;
    const total = built.agencies.length;
    const sum: Result = { created: 0, filled: 0, unchanged: 0 };
    let done = 0;
    setProgress({ done, total });
    while (done < total) {
      const batch = built.agencies.slice(done, done + BATCH);
      const saved = await run<Result>("/api/dashboard/companies/import", { body: { agencies: batch, existing }, refresh: false });
      if (!saved) break;
      sum.created += saved.created;
      sum.filled += saved.filled;
      sum.unchanged += saved.unchanged;
      done += batch.length;
      setProgress({ done, total });
    }
    setProgress(null);
    setResult({ ...sum, complete: done === total });
  }

  if (result?.complete) return <Card title="Import finished">
    <p className="text-sm leading-6" role="status">{count(result.created, "agency", "agencies")} added.{result.filled > 0 && ` ${count(result.filled, "saved agency", "saved agencies")} filled in.`}{result.unchanged > 0 && ` ${count(result.unchanged, "was", "were")} already saved and left as ${result.unchanged === 1 ? "it is" : "they are"}.`}</p>
    <div className="mt-5 flex flex-wrap gap-2"><ButtonLink href="/dashboard/companies">See all agencies</ButtonLink><Button variant="secondary" onClick={() => { setFile(null); setResult(null); }}>Import another file</Button></div>
  </Card>;

  return <div className="space-y-6">
    <Card title="1. Choose your file" description={`A CSV file with one agency per row, up to ${MAX_ROWS} rows.`}>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" aria-label="CSV file" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
      <div onDragOver={(event) => { event.preventDefault(); setDropActive(true); }} onDragLeave={() => setDropActive(false)} onDrop={(event) => { event.preventDefault(); setDropActive(false); void choose(event.dataTransfer.files[0]); }}
        className={`flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-7 text-center text-sm ${dropActive ? "border-[#a4502f] bg-[#fdf6f3]" : "border-[#dcdcd6]"}`}>
        {file ? <p className="flex items-center gap-2 font-700"><FileSpreadsheet size={16} className="shrink-0 text-[#4f7a54]" aria-hidden /><span className="break-all">{file.name}</span></p> : <p className="text-[#6b6d66]">Drop the file here, or</p>}
        <Button variant={file ? "secondary" : "primary"} icon={<Upload size={14} aria-hidden />} disabled={Boolean(progress)} onClick={() => input.current?.click()}>{file ? "Choose another file" : "Choose a CSV file"}</Button>
      </div>
    </Card>

    {file && <Card title="2. Match each column" description="Check every column of your file and choose where it goes. We filled in the ones we recognised.">
      <CheckboxField label="The first row has the column names" name="has_header" checked={hasHeader} onChange={setHasHeader} className="mb-4" />
      <div className="relative overflow-x-auto rounded-lg border border-[#e7e7e3]">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Columns of your file and where they go</caption>
          <thead><tr className="border-b border-[#efefeb]"><th scope="col" className={headClass}>Column in your file</th><th scope="col" className={headClass}>Examples</th><th scope="col" className={`w-64 ${headClass}`}>Goes to</th></tr></thead>
          <tbody>{headers.map((header, index) => {
            const examples = [...new Set(rows.map((row) => row[index]).filter(Boolean))].slice(0, 3);
            return <tr key={index} className="border-b border-[#f3f3f0] last:border-0">
              <th scope="row" className="break-words px-4 py-3 font-700">{header}</th>
              <td className="max-w-xs px-4 py-3 text-xs text-[#6b6d66]">{examples.length ? examples.map((example, at) => <span key={at} className="block truncate">{example}</span>) : "Empty"}</td>
              <td className="px-4 py-3"><select aria-label={`${header} goes to`} value={mapping[index] ?? ""} disabled={Boolean(progress)} onChange={(event) => setMapping(setColumn(mapping, index, (event.target.value || null) as AgencyField | null))}
                className={`${selectClass} ${mapping[index] ? "border-[#4f7a54] font-700" : "border-[#dcdcd6] text-[#6b6d66]"}`}>
                <option value="">Don&apos;t import</option>
                {AGENCY_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}
              </select></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className={`mt-3 text-xs leading-5 ${named ? "text-[#6b6d66]" : "text-[#b3261e]"}`} role="status">{named ? "Anything without a place of its own, such as a contact person, can go to Notes. Notes can take several columns." : "Choose which column has the agency name to continue."}</p>
    </Card>}

    {built && <Card title="3. Check and import" description={`${count(built.agencies.length, "agency", "agencies")} ready from ${count(rows.length, "row", "rows")}.`}>
      {built.agencies.length > 0 && <div className="relative overflow-x-auto rounded-lg border border-[#e7e7e3]">
        <table className="w-full min-w-[560px] text-left text-xs">
          <caption className="sr-only">How the first agencies will be saved</caption>
          <thead><tr className="border-b border-[#efefeb]">{shownFields.map((field) => <th key={field.key} scope="col" className={headClass}>{field.label}</th>)}</tr></thead>
          <tbody>{built.agencies.slice(0, 5).map((agency, index) => <tr key={index} className="border-b border-[#f3f3f0] last:border-0">{shownFields.map((field) => <td key={field.key} className="max-w-56 truncate px-4 py-3">
            {field.key === "kind" ? LABELS.company[agency.kind as keyof typeof LABELS.company] : agency[field.key] ?? <span className="text-[#717369]">—</span>}</td>)}</tr>)}</tbody>
        </table>
      </div>}
      {built.agencies.length > 5 && <p className="mt-2 text-xs text-[#6b6d66]">and {built.agencies.length - 5} more.</p>}
      {built.combined > 0 && <p className="mt-3 text-xs text-[#6b6d66]">{count(built.combined, "row repeats an agency", "rows repeat an agency")} already in the file and {built.combined === 1 ? "is" : "are"} combined with it.</p>}
      <Remarks title={`${count(built.skipped.length, "row is", "rows are")} left out`} items={built.skipped} />
      <Remarks title={`${count(built.changed.length, "detail", "details")} to check`} items={built.changed} />

      <fieldset className="mt-5 border-t border-[#efefeb] pt-5">
        <legend className="sr-only">Agencies that are already saved</legend>
        <p className="text-[10px] font-800 uppercase tracking-[.14em] text-[#6f716b]">If an agency is already saved</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">{([["skip", "Leave it as it is"], ["fill", "Fill in only what is missing"]] as const).map(([value, label]) => <label key={value}
          className={`flex cursor-pointer items-center gap-2 rounded-md border bg-white px-3 py-2.5 text-xs font-700 ${existing === value ? "border-[#20211f]" : "border-[#e7e7e3] hover:border-[#cfcfc8]"}`}>
          <input type="radio" name="existing" value={value} checked={existing === value} onChange={() => setExisting(value)} className="h-4 w-4 shrink-0 accent-[#20211f]" />{label}
        </label>)}</div>
      </fieldset>
      {result && !result.complete && <p className="mt-4 rounded-md border border-[#e6c3b4] bg-[#f8e8df] px-3 py-2 text-xs leading-5 text-[#8a3f22]" role="alert">The import stopped part way: {count(result.created, "agency was", "agencies were")} added. Press Import again to carry on; the ones already saved are not added twice.</p>}
      <Button className="mt-5" disabled={pending || Boolean(progress) || !built.agencies.length} onClick={importAll}>{progress ? `Importing ${progress.done} of ${progress.total}…` : `Import ${count(built.agencies.length, "agency", "agencies")}`}</Button>
    </Card>}
  </div>;
}

function Remarks({ title, items }: { title: string; items: Remark[] }) {
  if (!items.length) return null;
  return <details className="mt-3 rounded-md border border-[#ecd9b6] bg-[#fbf5e9] px-3 py-2 text-xs text-[#7a5520]">
    <summary className="cursor-pointer font-700">{title}</summary>
    <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">{items.map((item, index) => <li key={index} className="break-words">Row {item.line}: {item.text}</li>)}</ul>
  </details>;
}
