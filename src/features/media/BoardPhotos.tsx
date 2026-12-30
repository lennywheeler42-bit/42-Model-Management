"use client";

import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useMutation } from "@/lib/use-mutation";
import type { MediaPhoto } from "./types";

const PAGE_SIZE = 48;

export type BoardPhoto = { id: string; label: string; photoId: string | null };

// The picture each public board shows for this talent (migration 049). A board with no
// picture of its own, or whose picture was hidden, shows the profile picture.
export function BoardPhotos({ talentId, boards, photos, canManage }: { talentId: string; boards: BoardPhoto[]; photos: MediaPhoto[]; canManage: boolean }) {
  const { run, pending } = useMutation();
  const [choosing, setChoosing] = useState<BoardPhoto | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);

  // As the website picks it: the featured photo, else the first one on the website.
  const onSite = photos.filter((photo) => photo.public);
  const main = onSite.find((photo) => photo.featured) ?? onSite[0];
  const choices = photos.filter((photo) => (photo.review_status ?? "approved") === "approved");

  async function save(board: BoardPhoto, photo: MediaPhoto | null) {
    const saved = await run(`/api/dashboard/talents/${talentId}/media/board-photo`, {
      body: { board_id: board.id, photo_id: photo?.id ?? null },
      success: photo ? `Picture changed on ${board.label} only` : `${board.label} now shows the profile picture`,
    });
    if (saved) setChoosing(null);
  }

  return <section className="space-y-4">
    <div><h3 className="text-sm font-800">Picture on each board</h3>
      <p className="mt-1 text-xs text-[#6b6d66]">Choose a different picture for each board. Changing one board never changes the others. A board without its own picture shows the profile picture (★).</p></div>

    {boards.length ? <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{boards.map((board) => {
      const chosen = photos.find((photo) => photo.id === board.photoId);
      const own = chosen?.public ? chosen : null;
      const picture = own ?? main;
      return <li key={board.id} className="min-w-0 overflow-hidden rounded-lg border border-[#e7e7e3] bg-white">
        <div className="relative aspect-[3/4] bg-[#efefeb]">
          {picture?.url ? /* eslint-disable-next-line @next/next/no-img-element -- signed private URLs bypass the shared optimizer */
            <img src={picture.url} alt={`Picture on ${board.label}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            : <span className="flex h-full items-center justify-center px-3 text-center text-xs text-[#6b6d66]">No photo on the website</span>}
          <span className="absolute left-2 top-2">{own ? <Badge tone="public">Own picture</Badge> : <Badge tone="neutral">Profile picture</Badge>}</span>
        </div>
        <div className="space-y-2 p-3">
          <p className="text-xs font-700">{board.label}</p>
          {chosen && !own && <p className="text-[11px] text-[#8a3f22]">Its own picture is hidden from the website, so the profile picture shows instead.</p>}
          {canManage && <Button size="sm" variant="secondary" className="w-full" icon={<ImageIcon size={13} />} disabled={pending || !choices.length} aria-label={`Change picture on ${board.label}`}
            onClick={() => { setShown(PAGE_SIZE); setChoosing(board); }}>Change picture</Button>}
          {canManage && chosen && <Button size="sm" variant="ghost" className="w-full" disabled={pending} aria-label={`Use the profile picture on ${board.label}`} onClick={() => void save(board, null)}>Use profile picture</Button>}
        </div>
      </li>;
    })}</ul> : <p className="text-xs text-[#6b6d66]">Not on any board that is on the website yet. Boards are chosen in the General tab.</p>}

    <Dialog open={Boolean(choosing)} onClose={() => setChoosing(null)} title={`Picture on ${choosing?.label ?? "this board"}`} wide
      description="Click a photo to use it on this board only. A private photo is also put on the website.">
      {choosing && <>
        {pending && <p role="status" className="mb-3 text-xs font-700">Saving…</p>}
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">{choices.slice(0, shown).map((photo) => {
          const current = photo.id === choosing.photoId;
          return <li key={photo.id}><button type="button" disabled={pending} aria-pressed={current} aria-label={`Use photo ${photos.indexOf(photo) + 1}${photo.title ? `, ${photo.title}` : ""}`} onClick={() => void save(choosing, photo)}
            className={`relative block aspect-[3/4] w-full overflow-hidden rounded-md border bg-[#efefeb] hover:border-[#20211f] disabled:opacity-60 ${current ? "border-[#20211f] ring-2 ring-[#20211f]" : "border-[#e7e7e3]"}`}>
            {photo.url && /* eslint-disable-next-line @next/next/no-img-element -- signed private URLs bypass the shared optimizer */
              <img src={photo.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
            <span className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
              {current && <Badge tone="public">Chosen</Badge>}
              {photo.featured && <Badge tone="review">Profile picture</Badge>}
              {!photo.public && <Badge tone="private">Private</Badge>}
            </span>
          </button></li>;
        })}</ul>
        {choices.length > shown && <div className="mt-4 flex justify-center"><Button variant="secondary" onClick={() => setShown((count) => count + PAGE_SIZE)}>Show more ({choices.length - shown} left)</Button></div>}
      </>}
    </Dialog>
  </section>;
}
