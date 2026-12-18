// Which stored copies of one photo can go. Pure, so it is unit-tested directly
// (tests/unit/media-crop.test.mts). `original` is the photo's own file when it lives
// in the same bucket: that is never a copy, whatever it is called.
export function staleCopies(found: string[], keep: string | null, original: string | null) {
  return [...new Set(found)].filter((path) => path !== keep && path !== original);
}

// A website copy made from the photo as it is stored now is named
// "<photo id>-<time in ms>.jpg", or "<photo id>-<time in ms>-v2.jpg" when made with
// the current settings (webCopyPlan below; writeWebCopy in publish.ts).
export const WEB_COPY_VERSION = "v2";
export function isWebCopyPath(photoId: string, path: string | null | undefined) {
  const name = (path ?? "").split("/").pop() ?? "";
  return name.startsWith(`${photoId}-`) && /^\d{13}(-v\d+)?\.jpg$/.test(name.slice(photoId.length + 1));
}
export function isCurrentWebCopyPath(photoId: string, path: string | null | undefined) {
  return isWebCopyPath(photoId, path) && (path ?? "").endsWith(`-${WEB_COPY_VERSION}.jpg`);
}

// Photos on the website whose copy was not made from the stored original with the
// current settings: the first CDS import's small files (about 950 px,
// "<photo id>-cds-<media id>.jpg"), and copies made before the v2 settings.
// Only library photos: elsewhere the website copy is the stored file itself.
export function hasOutdatedWebCopy(photo: { id: string; public: boolean; storage_bucket: string; public_storage_path: string | null }, libraryBucket: string) {
  return photo.public && Boolean(photo.public_storage_path) && photo.storage_bucket === libraryBucket && !isCurrentWebCopyPath(photo.id, photo.public_storage_path);
}

// How the website copy is made from a photo of this upright size (owner, 2026-12-18:
// soft photos on the website, fixed without editing or replacing the originals).
// - Long edge at most 2400 px. A smaller photo is enlarged on the server to at least
//   1800 px with a high-quality (Lanczos) resize, so phones and laptops never stretch
//   a small file themselves, which looks softer.
// - A light unsharp mask on the copy only, a little stronger the more the photo was
//   enlarged; flat areas such as skin are left almost untouched (m1 small), so it
//   brings back edge definition without retouching.
export const WEB_EDGE = 2400;
export const MIN_WEB_EDGE = 1800;
export function webCopyPlan(width: number, height: number) {
  const long = Math.max(width, height, 1);
  const target = Math.min(WEB_EDGE, Math.max(long, MIN_WEB_EDGE));
  const enlargement = target / long;
  const sigma = enlargement <= 1 ? 0.6 : Math.min(1.4, 0.6 + 0.45 * (enlargement - 1));
  return { target, sigma: Number(sigma.toFixed(2)), enlargement: Number(enlargement.toFixed(3)) };
}
