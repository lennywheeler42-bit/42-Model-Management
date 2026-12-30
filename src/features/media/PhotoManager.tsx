"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowDown, ArrowUp, Check, Crop, Globe2, GripVertical, Lock, Pencil, Star, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SelectField, TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { readForm } from "@/lib/read-form";
import { useMutation } from "@/lib/use-mutation";
import { PhotoCropDialog } from "./PhotoCropDialog";
import { categoryLabel, categoryOf } from "./portfolio";
import { selectionPlan, toggleSelection } from "./selection";
import { IMAGE_MIME_TYPES, IMAGE_TYPES, MAX_IMAGE_BYTES, type MediaPhoto } from "./types";
import { FinalError, runAll, withRetry } from "./upload";
import { LIBRARY_BUCKET } from "./urls";

const PAGE_SIZE = 48;
// Showing a photo makes its web copy from the original, which can be very large.
const WEBSITE_CHANGES_AT_ONCE = 3;
const FILTERS = [
  { key: "all", label: "All", matches: () => true },
  { key: "website", label: "On website", matches: (photo: MediaPhoto) => photo.public },
  { key: "private", label: "Private", matches: (photo: MediaPhoto) => !photo.public },
  { key: "digital", label: "Digitals", matches: (photo: MediaPhoto) => categoryOf(photo.image_type) === "digital" },
  { key: "unsorted", label: "Unsorted", matches: (photo: MediaPhoto) => !categoryOf(photo.image_type) },
  { key: "cds", label: "From CDS", matches: (photo: MediaPhoto) => photo.source === "cds" },
] as const;

const approved = (photo: MediaPhoto) => (photo.review_status ?? "approved") === "approved";

export function PhotoManager({ talentId, photos, canManage }: { talentId: string; photos: MediaPhoto[]; canManage: boolean }) {
  const { run, pending } = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [source, setSource] = useState(photos);
  const [order, setOrder] = useState(photos);
  const [dragging, setDragging] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [failedUploads, setFailedUploads] = useState<{ item: File; reason: string }[]>([]);
  const [editing, setEditing] = useState<MediaPhoto | null>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [publishing, setPublishing] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [changing, setChanging] = useState<{ done: number; total: number; show: boolean } | null>(null);
  const lastTicked = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeCrop = useCallback(() => setCropping(null), []);
  const base = `/api/dashboard/talents/${talentId}/media`;

  // Fresh server data (after router.refresh) replaces any local ordering.
  if (source !== photos) {
    setSource(photos);
    setOrder(photos);
  }

  async function upload(files: File[]) {
    const valid = files.filter((file) => IMAGE_MIME_TYPES.includes(file.type) && file.size <= MAX_IMAGE_BYTES);
    if (valid.length < files.length) toast.error("Only JPG, PNG, or WebP images up to 25 MB can be uploaded; other files were skipped.");
    if (!valid.length) return;
    const client = createClient();
    setFailedUploads([]);
    setUploading({ done: 0, total: valid.length });
    // Several at once; each keeps the place it was chosen in, whichever finishes first.
    const failed = await runAll(valid, async (file, index) => {
      const id = crypto.randomUUID();
      const path = `${talentId}/originals/${id}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80)}`;
      await withRetry(async () => {
        const { error } = await client.storage.from(LIBRARY_BUCKET).upload(path, file, { contentType: file.type });
        // An earlier try that only lost its answer left the file there.
        if (error && !/exists|duplicate/i.test(error.message)) throw new Error("It did not reach the server.");
      });
      await withRetry(async () => {
        const response = await fetch(base, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, display_order: order.length + index, storage_path: path, title: file.name.replace(/\.[^.]+$/, ""), alt_text: "", original_file_name: file.name, mime_type: file.type, file_size: file.size }),
        });
        if (response.ok) return;
        const reason = (await response.json().catch(() => null))?.error ?? "It could not be saved.";
        throw response.status >= 500 ? new Error(reason) : new FinalError(reason);
      });
    }, { onSettled: (done) => setUploading({ done, total: valid.length }) });
    setUploading(null);
    setFailedUploads(failed);
    const uploaded = valid.length - failed.length;
    if (uploaded) toast.success(`${uploaded} image${uploaded === 1 ? "" : "s"} uploaded (private until made public)`);
    if (failed.length) toast.error(`${failed.length} of ${valid.length} uploads failed. You can try them again.`);
    router.refresh();
  }

  // Closing the page stops uploads and website changes: ask first.
  const busy = Boolean(uploading || changing);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function saveOrder(next: MediaPhoto[]) {
    setOrder(next);
    await run(`${base}/order`, { body: { photo_ids: next.map((photo) => photo.id) }, success: "Order saved" });
  }

  // Order is always the whole gallery's. While a filter is on, a photo swaps with the
  // next one showing, and the rest keep their places.
  const visible = order.filter(FILTERS.find((item) => item.key === filter)!.matches);
  function move(index: number, delta: number) {
    const neighbour = visible[index + delta];
    if (!neighbour) return;
    const from = order.indexOf(visible[index]);
    const to = order.indexOf(neighbour);
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    void saveOrder(next);
  }

  // The server also puts the photo on the website if it is private (.../featured/route.ts).
  const makePrimary = (photo: MediaPhoto) => run(`${base}/featured`, { body: { photo_id: photo.id }, success: photo.public ? "Profile picture changed" : "Profile picture changed and shown on the website" });

  async function publishAll() {
    setPublishing(true);
    let published = 0, failed = 0;
    // A large book takes several calls; each saves what it finished.
    for (let round = 0; round < 40; round += 1) {
      const result = await run<{ published: number; failed: number; remaining: number }>(`${base}/publish-all`, { refresh: false });
      if (!result) break;
      published += result.published;
      failed += result.failed;
      if (!result.remaining || !result.published) break;
    }
    setPublishing(false);
    toast.success(`${published} photo${published === 1 ? "" : "s"} now on the website${failed ? ` (${failed} failed)` : ""}`);
    router.refresh();
  }

  // Ticked photos. The buttons change only the photos that need it (selection.ts).
  const plan = selectionPlan(order, selected);
  const working = pending || publishing || Boolean(changing);

  function tick(id: string, range: boolean) {
    setSelected(toggleSelection(selected, visible.slice(0, shown).map((photo) => photo.id), id, range ? lastTicked.current : null));
    lastTicked.current = id;
  }

  async function changeSelected(show: boolean) {
    const targets = show ? plan.toShow : plan.toHide;
    if (!targets.length) return;
    if (!show && targets.some((photo) => photo.featured) && !window.confirm("The profile picture is one of the photos you are hiding. The website will show another photo instead. Hide it too?")) return;
    setChanging({ done: 0, total: targets.length, show });
    const failed = await runAll(targets, async (photo) => {
      const response = await fetch(`${base}/${photo.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ public: show }) });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "It could not be saved.");
    }, { atOnce: WEBSITE_CHANGES_AT_ONCE, onSettled: (done) => setChanging({ done, total: targets.length, show }) });
    setChanging(null);
    // Photos that failed stay ticked, so the same button tries them again.
    setSelected(new Set(failed.map((failure) => failure.item.id)));
    lastTicked.current = null;
    const changed = targets.length - failed.length;
    if (changed) toast.success(`${changed} photo${changed === 1 ? "" : "s"} ${show ? "now on" : "removed from"} the website`);
    if (failed.length) toast.error(`${failed.length} photo${failed.length === 1 ? "" : "s"} could not be changed and ${failed.length === 1 ? "is" : "are"} still ticked: ${failed[0].reason}`);
    router.refresh();
  }

  function drop(targetId: string) {
    if (!dragging || dragging === targetId) return;
    const next = order.filter((photo) => photo.id !== dragging);
    next.splice(next.findIndex((photo) => photo.id === targetId), 0, order.find((photo) => photo.id === dragging)!);
    setDragging(null);
    void saveOrder(next);
  }

  async function saveDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const saved = await run(`${base}/${editing.id}`, { method: "PATCH", body: readForm(event.currentTarget), success: "Image details saved" });
    if (saved) setEditing(null);
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="text-sm font-800">Images</h3><p className="mt-1 text-xs text-[#6b6d66]">{order.length} photo{order.length === 1 ? "" : "s"} in this gallery. New uploads are private. Tick the photos you want, then choose <strong>Show on website</strong> or <strong>Hide from website</strong>. Hold Shift to tick a whole row; click <strong>★</strong> to make a photo the profile picture, which also puts it on the website. Drag to reorder.</p></div>
      {canManage && <>
        <input ref={input} type="file" accept={IMAGE_MIME_TYPES.join(",")} multiple className="sr-only" aria-label="Upload images" onChange={(event) => { void upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <Button size="sm" icon={<Upload size={13} />} disabled={Boolean(uploading)} onClick={() => input.current?.click()}>{uploading ? `Uploading ${uploading.done}/${uploading.total}…` : "Upload images"}</Button>
      </>}
    </div>

    {canManage && order.length > 0 && (() => {
      const onSite = order.filter((photo) => photo.public).length;
      const ready = order.filter((photo) => !photo.public && (photo.review_status ?? "approved") === "approved").length;
      return <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-xs ${onSite ? "bg-[#e4eee5] text-[#3f6a45]" : "bg-[#f7ecd8] text-[#7a5520]"}`}>
        <span><strong>{onSite} of {order.length}</strong> photo{order.length === 1 ? "" : "s"} {onSite === 1 ? "is" : "are"} on the website.{!onSite && " The website shows only photos marked “On website”, so this profile will have no pictures until you add some."}</span>
        {ready > 0 && <Button size="sm" variant={onSite ? "secondary" : "primary"} icon={<Globe2 size={13} />} disabled={working}
          onClick={() => { if (ready < 25 || window.confirm(`Put all ${ready} private photos on the public website?`)) void publishAll(); }}>{publishing ? "Publishing…" : `Show all on website (${ready})`}</Button>}
      </div>;
    })()}

    {canManage && (() => {
      const hidden = order.find((photo) => photo.featured && !photo.public);
      return hidden && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#f8e8df] px-4 py-3 text-xs text-[#8a3f22]">
        <span><strong>The profile picture is private,</strong> so the website and the preview show another photo instead.</span>
        {approved(hidden) ? <Button size="sm" icon={<Globe2 size={13} />} disabled={working} onClick={() => void makePrimary(hidden)}>Show it on the website</Button> : <span>Approve the photo first.</span>}
      </div>;
    })()}

    {canManage && <div onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDropActive(true); } }} onDragLeave={() => setDropActive(false)}
      onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); setDropActive(false); if (!uploading) void upload(Array.from(event.dataTransfer.files)); } }}
      className={`rounded-lg border border-dashed px-4 py-5 text-center text-xs transition-colors ${dropActive ? "border-[#a4502f] bg-[#fdf6f3] text-[#a9593d]" : "border-[#dcdcd6] text-[#717369]"}`}>
      {uploading ? <div role="status">
        <p className="font-700 text-[#3d3f3a]">{uploading.done} of {uploading.total} uploaded. Keep this page open.</p>
        <div className="mx-auto mt-3 h-1.5 max-w-sm overflow-hidden rounded-full bg-[#efefeb]"><div className="h-full rounded-full bg-[#4f7a54] transition-[width]" style={{ width: `${(uploading.done / uploading.total) * 100}%` }} /></div>
      </div> : "Drop JPG, PNG, or WebP files here, as many as you like (up to 25 MB each)"}
    </div>}

    {failedUploads.length > 0 && !uploading && <div className="rounded-lg border border-[#e6c3b4] bg-[#f8e8df] px-4 py-3 text-xs text-[#8a3f22]" role="alert">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-700">{failedUploads.length} photo{failedUploads.length === 1 ? " was" : "s were"} not uploaded</p>
        <Button size="sm" variant="secondary" icon={<Upload size={13} />} onClick={() => void upload(failedUploads.map((item) => item.item))}>Try again</Button></div>
      <ul className="mt-2 space-y-1">{failedUploads.slice(0, 8).map((item, index) => <li key={index} className="break-words">{item.item.name}: {item.reason}</li>)}{failedUploads.length > 8 && <li>and {failedUploads.length - 8} more</li>}</ul>
    </div>}

    {order.length > 12 && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter photos">{FILTERS.map((item) => {
      const total = order.filter(item.matches).length;
      return (item.key === "all" || total > 0) && <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => { setFilter(item.key); setShown(PAGE_SIZE); }}
        className={`rounded-full border px-3 py-1 text-xs font-700 ${filter === item.key ? "border-[#20211f] bg-[#20211f] text-white" : "border-[#dcdcd6] text-[#5f615b] hover:border-[#20211f]"}`}>{item.label} ({total})</button>;
    })}</div>}

    {canManage && visible.length > 0 && <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs ${plan.chosen.length || changing ? "sticky top-[72px] z-10 border-[#20211f] bg-white shadow-md" : "border-[#e7e7e3] bg-[#fafaf8]"}`} role="group" aria-label="Selected photos">
      {changing ? <p role="status" className="py-1.5 font-700">{changing.show ? "Putting on the website" : "Removing from the website"}: {changing.done} of {changing.total}. Keep this page open.</p> : <>
        <p className="mr-1 font-700" aria-live="polite">{plan.chosen.length ? `${plan.chosen.length} selected` : "Tick photos to show or hide them together"}</p>
        {plan.chosen.length > 0 && <>
          <Button size="sm" icon={<Globe2 size={13} />} disabled={working || !plan.toShow.length} onClick={() => void changeSelected(true)}>Show on website ({plan.toShow.length})</Button>
          <Button size="sm" variant="secondary" icon={<Lock size={13} />} disabled={working || !plan.toHide.length} onClick={() => void changeSelected(false)}>Hide from website ({plan.toHide.length})</Button>
        </>}
        <Button size="sm" variant="ghost" icon={<Check size={13} />} disabled={working} onClick={() => setSelected(new Set([...selected, ...visible.map((photo) => photo.id)]))}>Select all ({visible.length})</Button>
        {plan.chosen.length > 0 && <Button size="sm" variant="ghost" icon={<X size={13} />} disabled={working} onClick={() => { setSelected(new Set()); lastTicked.current = null; }}>Clear</Button>}
        {plan.needApproval.length > 0 && <span className="text-[#7a5520]">{plan.needApproval.length} from the talent must be approved first.</span>}
      </>}
    </div>}

    {visible.length ? <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{visible.slice(0, shown).map((photo, index) => <li key={photo.id}
      draggable={canManage} onDragStart={() => setDragging(photo.id)} onDragEnd={() => setDragging(null)} onDragOver={(event) => { if (dragging) event.preventDefault(); }} onDrop={() => drop(photo.id)}
      className={`group overflow-hidden rounded-lg border bg-white ${dragging === photo.id ? "opacity-40" : ""} ${selected.has(photo.id) ? "border-[#20211f] ring-2 ring-[#20211f]" : photo.featured ? "border-[#a4502f]" : "border-[#e7e7e3]"}`}>
      <div className="relative aspect-[3/4] bg-[#efefeb]">
        {photo.url && /* eslint-disable-next-line @next/next/no-img-element -- signed private URLs bypass the shared optimizer */
          <img src={photo.url} alt={photo.alt_text || photo.title || "Talent image"} loading="lazy" decoding="async" className="h-full w-full object-cover" style={photo.focal_point ? { objectPosition: `${photo.focal_point.x}% ${photo.focal_point.y}%` } : undefined} />}
        {/* The whole picture ticks the photo, for a mouse or a finger; the box is the keyboard's. */}
        {canManage && <div aria-hidden onClick={(event) => { if (!working) tick(photo.id, event.shiftKey); }} className="absolute inset-0 cursor-pointer select-none" />}
        <div className="pointer-events-none absolute left-2 right-11 top-2 flex flex-wrap gap-1">
          <span className="rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-800">#{order.indexOf(photo) + 1}</span>
          {photo.featured && <Badge tone="review">Primary</Badge>}
          {photo.cropped && <Badge tone="internal">Cropped</Badge>}
          {categoryLabel(photo.image_type) && <Badge tone="neutral">{categoryLabel(photo.image_type)}</Badge>}
          {photo.public ? <Badge tone="public">On website</Badge> : <Badge tone="private">Private</Badge>}
          {photo.review_status === "pending" && <Badge tone="review">From talent · review</Badge>}
          {photo.review_status === "rejected" && <Badge tone="inactive">Not used</Badge>}
        </div>
        {canManage && <button type="button" role="checkbox" aria-checked={selected.has(photo.id)} aria-label={`Select photo ${order.indexOf(photo) + 1}`} disabled={working} onClick={(event) => tick(photo.id, event.shiftKey)}
          className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md border-2 shadow-sm disabled:opacity-60 ${selected.has(photo.id) ? "border-[#20211f] bg-[#20211f] text-white" : "border-[#6b6d66] bg-white/90 text-transparent hover:border-[#20211f]"}`}><Check size={16} strokeWidth={3} aria-hidden /></button>}
        {canManage && <span className="pointer-events-none absolute bottom-2 right-2 hidden cursor-grab rounded bg-white/90 p-1 text-[#6f716b] group-hover:block" aria-hidden><GripVertical size={14} /></span>}
      </div>
      <div className="space-y-2 p-3">
        <p className="truncate text-xs font-700" title={photo.title ?? undefined}>{photo.title || "Untitled"}</p>
        {photo.photographer && <p className="truncate text-[11px] text-[#6b6d66]">© {photo.photographer}</p>}
        {canManage && photo.review_status === "pending" && <div className="flex gap-1.5">
          <Button size="sm" variant="success" disabled={pending} onClick={() => run(`${base}/${photo.id}`, { method: "PATCH", body: { review_status: "approved" }, success: "Digital approved" })}>Approve</Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(`${base}/${photo.id}`, { method: "PATCH", body: { review_status: "rejected" }, success: "Marked as not used" })}>Reject</Button>
        </div>}
        {canManage && <Button size="sm" className="w-full" variant={photo.public ? "success" : "secondary"} icon={photo.public ? <Globe2 size={13} /> : <Lock size={13} />}
          disabled={working || (!photo.public && Boolean(photo.review_status) && photo.review_status !== "approved")}
          title={photo.public ? "Click to remove from the website (the original is kept)" : "Click to show this photo on the website"}
          onClick={() => run(`${base}/${photo.id}`, { method: "PATCH", body: { public: !photo.public }, success: photo.public ? "Removed from the website" : "Now on the website" })}>
          {photo.public ? "On website" : photo.review_status && photo.review_status !== "approved" ? "Approve first" : "Show on website"}
        </Button>}
        {canManage && <div className="flex flex-wrap gap-1">
          <IconButton label="Move earlier" onClick={() => move(index, -1)} disabled={pending || index === 0}><ArrowUp size={13} /></IconButton>
          <IconButton label="Move later" onClick={() => move(index, 1)} disabled={pending || index === visible.length - 1}><ArrowDown size={13} /></IconButton>
          <IconButton label={photo.featured && photo.public ? "Profile picture" : approved(photo) ? "Make profile picture" : "Approve this photo before making it the profile picture"} disabled={pending || (photo.featured && photo.public) || !approved(photo)} onClick={() => void makePrimary(photo)}><Star size={13} /></IconButton>
          <IconButton label="Edit photo (crop or flip)" onClick={() => setCropping(photo.id)}><Crop size={13} /></IconButton>
          <IconButton label="Edit details" onClick={() => setEditing(photo)}><Pencil size={13} /></IconButton>
          <IconButton label="Archive image" disabled={pending} onClick={() => window.confirm("Archive this image? It is removed from the website and hidden here; the original file is kept.") && run(`${base}/${photo.id}`, { method: "PATCH", body: { archived: true }, success: "Image archived" })}><Archive size={13} /></IconButton>
        </div>}
      </div>
    </li>)}</ul> : <EmptyState title={order.length ? "No photos match this filter" : "No images yet"}>{canManage && !order.length ? "Upload images to build this talent's book." : undefined}</EmptyState>}

    {visible.length > shown && <div className="flex justify-center"><Button variant="secondary" onClick={() => setShown((count) => count + PAGE_SIZE)}>Show more ({visible.length - shown} left)</Button></div>}

    {cropping && <PhotoCropDialog talentId={talentId} photoId={cropping} onClose={closeCrop} />}

    <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title="Image details" description="Alt text describes the image for screen readers and search engines." wide>
      {editing && <form onSubmit={saveDetails} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Title" name="title" defaultValue={editing.title} />
          <TextField label="Alt text" name="alt_text" defaultValue={editing.alt_text} />
          <TextField label="Photographer" name="photographer" defaultValue={editing.photographer} />
          <SelectField label="Image type" name="image_type" defaultValue={editing.image_type} options={IMAGE_TYPES} />
          <TextField label="Type of work" name="type_of_work" defaultValue={editing.type_of_work} hint="e.g. Editorial, Campaign" />
          <TextField label="Publication / client" name="support_name" defaultValue={editing.support_name} />
          <TextField label="Country of publication" name="country_of_publication" defaultValue={editing.country_of_publication} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Focal X (%)" name="focal_x" type="number" min={0} max={100} defaultValue={editing.focal_point?.x ?? 50} />
            <TextField label="Focal Y (%)" name="focal_y" type="number" min={0} max={100} defaultValue={editing.focal_point?.y ?? 50} />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-[#efefeb] pt-4"><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={pending}>Save</Button></div>
      </form>}
    </Dialog>
  </section>;
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
    className="rounded border border-[#e7e7e3] p-1.5 text-[#5f615b] hover:border-[#20211f] hover:text-[#20211f] disabled:cursor-not-allowed disabled:opacity-40">{children}</button>;
}
