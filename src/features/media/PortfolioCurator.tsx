"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, Sparkles, Star } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { adjacentRepeats, categoryOf, PORTFOLIO_CATEGORIES, softPhotos, QUALITY_FLAGS, sequencePortfolio, type CuratedPhoto, type PortfolioCategory, type QualityFlag } from "./portfolio";
import type { MediaPhoto } from "./types";

const BATCH = 10;

type Review = { id: string; category: PortfolioCategory | null; score: number; flags: QualityFlag[]; group: string | null; note: string; sharpness: number | null; width: number | null; height: number | null };
type Row = Review & { onSite: boolean };

// "Organize portfolio": the AI reviews the photos (category, strength, quality,
// look-alikes) and proposes the editorial running order. The agent changes any
// category, drags photos into another order, picks the cover and chooses what is
// on the website, then approves. Photos are never edited: only their category,
// place and visibility are saved.
export function PortfolioCurator({ talentId, photos, publicHref }: { talentId: string; photos: MediaPhoto[]; publicHref: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"website" | "all">("website");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [aiUsed, setAiUsed] = useState(true);
  const [dragging, setDragging] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const base = `/api/dashboard/talents/${talentId}/media`;
  const byId = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const usable = photos.filter((photo) => (photo.review_status ?? "approved") === "approved");
  const candidates = scope === "website" ? usable.filter((photo) => photo.public) : usable;

  async function review() {
    const list = candidates;
    const found: Review[] = [];
    let ai = true;
    setRows(null);
    setProgress({ done: 0, total: list.length });
    for (let start = 0; start < list.length; start += BATCH) {
      const ids = list.slice(start, start + BATCH).map((photo) => photo.id);
      const response = await fetch(`${base}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photo_ids: ids }) }).catch(() => null);
      const payload = await response?.json().catch(() => null);
      if (!response?.ok) {
        toast.error(payload?.error ?? "The review stopped. Try again.");
        setProgress(null);
        return;
      }
      ai &&= Boolean(payload.ai);
      // Look labels are per batch; keep them per batch so two batches never merge looks by accident.
      found.push(...(payload.reviews as Review[]).map((item) => ({ ...item, group: item.group ? `${start}:${item.group}` : null })));
      setProgress({ done: Math.min(list.length, start + BATCH), total: list.length });
    }
    setAiUsed(ai);
    const soft = softPhotos(found);
    const curated: Row[] = found.map((item) => ({
      ...item,
      flags: soft.has(item.id) && !item.flags.includes("blurry") ? [...item.flags, "blurry" as const] : item.flags,
      category: item.category ?? categoryOf(byId.get(item.id)?.image_type),
      onSite: Boolean(byId.get(item.id)?.public),
    }));
    const cover = list.find((photo) => photo.featured)?.id ?? null;
    const order = sequencePortfolio(curated, { coverId: ai ? null : cover });
    setRows(order.map((id) => curated.find((item) => item.id === id)!));
    setProgress(null);
  }

  function resequence() {
    if (!rows) return;
    const order = sequencePortfolio(rows, { coverId: rows[0]?.id });
    setRows(order.map((id) => rows.find((item) => item.id === id)!));
  }

  const update = (id: string, change: Partial<Row>) => setRows((current) => current?.map((row) => (row.id === id ? { ...row, ...change } : row)) ?? null);
  function drop(targetId: string) {
    if (!rows || !dragging || dragging === targetId) return;
    const next = rows.filter((row) => row.id !== dragging);
    next.splice(next.findIndex((row) => row.id === targetId), 0, rows.find((row) => row.id === dragging)!);
    setRows(next);
    setDragging(null);
  }
  const makeCover = (id: string) => setRows((current) => current && [current.find((row) => row.id === id)!, ...current.filter((row) => row.id !== id)]);

  async function approve() {
    if (!rows) return;
    setSaving(true);
    const send = (url: string, method: string, body: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((response) => response.ok);
    let failed = 0;
    // Category and visibility, a few at a time.
    const changes = rows.flatMap((row) => {
      const photo = byId.get(row.id)!;
      const body: Record<string, unknown> = {};
      if (row.category && categoryOf(photo.image_type) !== row.category) body.image_type = row.category;
      if (row.onSite !== photo.public) body.public = row.onSite;
      return Object.keys(body).length ? [{ id: row.id, body }] : [];
    });
    for (let start = 0; start < changes.length; start += 3) {
      const results = await Promise.all(changes.slice(start, start + 3).map((change) => send(`${base}/${change.id}`, "PATCH", change.body)));
      failed += results.filter((ok) => !ok).length;
    }
    // The approved order first, then every other photo where it was.
    const reviewed = new Set(rows.map((row) => row.id));
    const order = [...rows.map((row) => row.id), ...photos.filter((photo) => !reviewed.has(photo.id)).map((photo) => photo.id)];
    if (!(await send(`${base}/order`, "POST", { photo_ids: order }))) failed += 1;
    const cover = rows.find((row) => row.onSite);
    if (cover && !byId.get(cover.id)?.featured && !(await send(`${base}/featured`, "POST", { photo_id: cover.id }))) failed += 1;
    setSaving(false);
    if (failed) toast.error(`${failed} change${failed === 1 ? "" : "s"} could not be saved. Refresh and try again.`);
    else toast.success("Portfolio organized");
    setOpen(false);
    setRows(null);
    router.refresh();
  }

  const repeats = rows ? new Set(adjacentRepeats(rows.map((row) => row.id), rows as CuratedPhoto[]).flat()) : new Set<string>();
  const flagged = rows?.filter((row) => row.flags.length).length ?? 0;

  return <>
    <Button size="sm" variant="secondary" icon={<Sparkles size={13} />} onClick={() => setOpen(true)} disabled={!usable.length}>Organize portfolio</Button>
    <Dialog open={open} onClose={() => !saving && setOpen(false)} wide title="Organize portfolio"
      description="The AI sorts the photos into categories, flags quality problems and proposes a running order. Nothing changes until you approve, and the photos themselves are never edited.">
      {!rows ? <div className="space-y-5">
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 text-xs font-800 uppercase tracking-[.12em] text-[#6b6d66]">Photos to review</legend>
          <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope === "website"} onChange={() => setScope("website")} /> On the website ({usable.filter((photo) => photo.public).length})</label>
          <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} /> Every approved photo, including private ones ({usable.length})</label>
        </fieldset>
        {progress ? <div role="status" className="text-sm">
          <p className="font-700">Reviewing {progress.done} of {progress.total}…</p>
          <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-[#efefeb]"><div className="h-full rounded-full bg-[#4f7a54] transition-[width]" style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }} /></div>
        </div> : <Button icon={<Sparkles size={14} />} disabled={!candidates.length} onClick={() => void review()}>Review {candidates.length} photo{candidates.length === 1 ? "" : "s"}</Button>}
      </div> : <div className="space-y-4">
        {!aiUsed && <p className="rounded-lg bg-[#f7ecd8] px-4 py-3 text-xs text-[#7a5520]">The AI review is not switched on yet, so only the measured checks ran (size, sharpness, exposure) and categories are the ones already set. Choose categories below and press <strong>Re-sequence</strong>.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5f615b]">
          <p>Proposed order. Drag to change it; the first photo on the website is the cover. {flagged > 0 && <strong className="text-[#b3261e]">{flagged} flagged for a look.</strong>}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={resequence}>Re-sequence</Button>
            {publicHref && <a href={publicHref} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-md border border-[#e7e7e3] px-3 py-1.5 font-800 uppercase tracking-[.12em] hover:border-[#20211f]">Preview</a>}
          </div>
        </div>
        <ol className="grid max-h-[60vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((row, index) => {
            const photo = byId.get(row.id);
            return <li key={row.id} draggable onDragStart={() => setDragging(row.id)} onDragEnd={() => setDragging(null)} onDragOver={(event) => { if (dragging) event.preventDefault(); }} onDrop={() => drop(row.id)}
              className={`overflow-hidden rounded-lg border bg-white ${index === 0 ? "border-[#a4502f]" : repeats.has(row.id) ? "border-[#e6c3b4]" : "border-[#e7e7e3]"} ${dragging === row.id ? "opacity-40" : ""} ${row.onSite ? "" : "opacity-70"}`}>
              <div className="relative bg-[#efefeb]">
                {photo?.url && /* eslint-disable-next-line @next/next/no-img-element -- signed private URLs */
                  <img src={photo.url} alt={photo.alt_text || "Talent photo"} loading="lazy" className="aspect-[3/4] w-full object-contain" />}
                <span className="absolute left-2 top-2 flex gap-1">
                  <span className="rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-800">#{index + 1}</span>
                  {index === 0 && <Badge tone="review">Cover</Badge>}
                  {aiUsed && <span className="rounded-full bg-[#20211f]/80 px-2 py-0.5 text-[9px] font-800 text-white">{row.score}/10</span>}
                </span>
                <span className="absolute right-2 top-2 cursor-grab rounded bg-white/90 p-1 text-[#6f716b]" aria-hidden><GripVertical size={13} /></span>
              </div>
              <div className="space-y-2 p-2.5 text-[11px]">
                <select aria-label="Category" value={row.category ?? ""} onChange={(event) => update(row.id, { category: (event.target.value || null) as PortfolioCategory | null })}
                  className="w-full rounded border border-[#e7e7e3] bg-white px-2 py-1 text-[11px]">
                  <option value="">Unsorted</option>
                  {PORTFOLIO_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
                {row.flags.length > 0 && <div className="flex flex-wrap gap-1">{row.flags.map((flag) => <Badge key={flag} tone="danger">{QUALITY_FLAGS[flag]}</Badge>)}</div>}
                {repeats.has(row.id) && <p className="text-[#a9593d]">Same look as its neighbour.</p>}
                {row.width && row.height && <p className="text-[#8a8c84]">{row.width} × {row.height} px</p>}
                {row.note && <p className="text-[#5f615b]">{row.note}</p>}
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={row.onSite} onChange={(event) => update(row.id, { onSite: event.target.checked })} /> On website</label>
                  {index > 0 && <button type="button" title="Make cover" aria-label="Make cover" onClick={() => makeCover(row.id)} className="rounded border border-[#e7e7e3] p-1 hover:border-[#20211f]"><Star size={12} /></button>}
                </div>
              </div>
            </li>;
          })}
        </ol>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[#efefeb] pt-4">
          <Button variant="ghost" disabled={saving} onClick={() => setRows(null)}>Start over</Button>
          <Button disabled={saving} onClick={() => void approve()}>{saving ? "Saving…" : "Approve and save"}</Button>
        </div>
      </div>}
    </Dialog>
  </>;
}
