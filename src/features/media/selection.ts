import type { MediaPhoto } from "./types";

// Ticking photos on the Media tab, to show or hide several at once. Pure, so it is
// unit-tested (tests/unit/media-selection.test.mts).

type Selectable = Pick<MediaPhoto, "id" | "public" | "review_status">;

// What each button would change: photos already where they should be are left alone,
// and a photo a talent sent must be approved before it can go on the website.
export function selectionPlan<T extends Selectable>(photos: readonly T[], selected: ReadonlySet<string>) {
  const chosen = photos.filter((photo) => selected.has(photo.id));
  const hidden = chosen.filter((photo) => !photo.public);
  const canShow = (photo: T) => (photo.review_status ?? "approved") === "approved";
  return { chosen, toShow: hidden.filter(canShow), toHide: chosen.filter((photo) => photo.public), needApproval: hidden.filter((photo) => !canShow(photo)) };
}

// Ticks or unticks one photo. With `from` (Shift held), every photo between the two,
// in the order showing, gets the same state as the one clicked.
export function toggleSelection(selected: ReadonlySet<string>, showing: readonly string[], id: string, from: string | null = null) {
  const next = new Set(selected);
  const select = !selected.has(id);
  const start = from === null ? -1 : showing.indexOf(from);
  const end = showing.indexOf(id);
  const ids = start < 0 || end < 0 ? [id] : showing.slice(Math.min(start, end), Math.max(start, end) + 1);
  for (const item of ids) {
    if (select) next.add(item);
    else next.delete(item);
  }
  return next;
}
