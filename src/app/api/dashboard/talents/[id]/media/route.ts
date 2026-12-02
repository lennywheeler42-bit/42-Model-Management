import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { log } from "@/lib/log";
import { firstIssue, optionalNumber, optionalText } from "@/lib/validation";
import { inspectImage, libraryPath, readStored, storeThumbnail } from "@/features/media/library";
import { LIBRARY_BUCKET } from "@/features/media/urls";
import { refreshPublicSite } from "@/features/public/cache";

export const maxDuration = 60;

// New media is always private: the original stays in model-photos and reaches the
// website only through an explicit promotion (PATCH /media/[photoId]).
const schema = z.object({
  // Chosen by the browser, so a request sent twice records the photo once.
  id: z.string().uuid().optional(),
  // Its place in the gallery: several uploads are saved at the same time.
  display_order: z.number().int().min(0).max(100_000).optional(),
  storage_path: z.string().trim().min(1).max(500),
  title: optionalText(160),
  alt_text: optionalText(240),
  photographer: optionalText(160),
  image_type: z.string().trim().max(40).optional(),
  original_file_name: optionalText(240),
  mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  file_size: optionalNumber,
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireApi("media.manage");
  if ("response" in auth) return auth.response;
  refreshPublicSite();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  if (!parsed.data.storage_path.startsWith(`${id}/originals/`)) return NextResponse.json({ error: "Invalid media path" }, { status: 400 });

  const { supabase } = auth.context;
  const photoId = parsed.data.id ?? randomUUID();
  const thumbnailPath = libraryPath(id, "thumbnails", `${photoId}.jpg`);
  let bytes: Buffer;
  try {
    bytes = await readStored(supabase, LIBRARY_BUCKET, parsed.data.storage_path);
  } catch (error) {
    // Storage did not answer: the file is kept and the browser asks again.
    log.warn("media", "upload not readable yet", { talent: id, error: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: "The photo could not be saved. Please try again." }, { status: 503 });
  }

  // The browser already stored the file; check that it really is an image before recording it.
  let image: Awaited<ReturnType<typeof inspectImage>>;
  let thumbnail: string | null = null;
  try {
    image = await inspectImage(bytes);
    // Without a thumbnail the gallery falls back to the original, so this never fails the upload.
    thumbnail = await storeThumbnail(supabase, thumbnailPath, bytes).catch((error: unknown) => {
      log.warn("media", "thumbnail failed", { talent: id, photo: photoId, error: error instanceof Error ? error.message : "unknown" });
      return null;
    });
  } catch (error) {
    log.warn("media", "upload rejected", { talent: id, error: error instanceof Error ? error.message : "unreadable" });
    await supabase.storage.from(LIBRARY_BUCKET).remove([parsed.data.storage_path]);
    return NextResponse.json({ error: "That file could not be read as an image." }, { status: 422 });
  }

  let position = parsed.data.display_order;
  if (position === undefined) position = (await supabase.from("talent_photos").select("id", { count: "exact", head: true }).eq("talent_id", id).is("archived_at", null)).count ?? 0;
  const { data, error } = await supabase.from("talent_photos").insert({
    ...parsed.data,
    id: photoId,
    talent_id: id,
    image_type: parsed.data.image_type || "portfolio",
    storage_bucket: LIBRARY_BUCKET,
    public: false,
    publish_to_website: false,
    display_order: position,
    thumbnail_path: thumbnail,
    mime_type: image.mime,
    file_size: image.fileSize,
    width: image.width,
    height: image.height,
    content_sha256: image.sha256,
  }).select("id").single();
  if (error?.code === "23505") {
    // The same request again: its first try saved the photo and only the answer was lost.
    const { data: earlier } = await supabase.from("talent_photos").select("id").eq("id", photoId).eq("talent_id", id).eq("storage_path", parsed.data.storage_path).maybeSingle();
    if (earlier) return NextResponse.json(earlier);
  }
  if (error) return databaseError(error, "save the media record");
  await writeAudit(supabase, { action: "media.uploaded", entityType: "talent", entityId: id, metadata: { photo_id: data.id } });
  return NextResponse.json(data, { status: 201 });
}
