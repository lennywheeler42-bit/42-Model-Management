import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { publicCopyChanges, sweepCopies, type PublishablePhoto } from "@/features/media/publish";
import { refreshPublicSite } from "@/features/public/cache";

const schema = z.object({ photo_id: z.string().uuid() });

// Making the website's copy of a large original can take a while.
export const maxDuration = 60;

// Sets the profile picture; set_featured_photo clears every other featured flag.
// The website shows only photos that are on it, so a private photo is put there as
// part of this (owner, 2026-12-29). It is published first: if that fails, the old
// profile picture stays. A photo the talent sent still needs approval before either.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireApi("media.manage");
  if ("response" in auth) return auth.response;
  refreshPublicSite();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });

  const { supabase } = auth.context;
  const { data: photo, error: loadError } = await supabase.from("talent_photos")
    .select("id,storage_path,storage_bucket,public_storage_path,cropped_path,public,review_status")
    .eq("id", parsed.data.photo_id).eq("talent_id", id).is("archived_at", null)
    .maybeSingle<PublishablePhoto & { public: boolean; review_status: string | null }>();
  if (loadError) return databaseError(loadError, "load the image");
  if (!photo) return NextResponse.json({ error: "Image not found" }, { status: 404 });
  if ((photo.review_status ?? "approved") !== "approved") return NextResponse.json({ error: "Approve this photo before making it the profile picture." }, { status: 409 });

  const publish = !photo.public || !photo.public_storage_path;
  if (publish) {
    const result = await publicCopyChanges(supabase, id, photo, true);
    if (result.error) return databaseError(result.error, "publish this image");
    // Only if nobody changed the website copy meanwhile; otherwise this one is not needed.
    const row = supabase.from("talent_photos").update({ ...result.changes, updated_at: new Date().toISOString() }).eq("id", photo.id);
    const { data: saved, error } = await (photo.public_storage_path ? row.eq("public_storage_path", photo.public_storage_path) : row.is("public_storage_path", null)).select("id");
    if (error || !saved?.length) {
      if (result.ownCopy) await supabase.storage.from("talent-public").remove([result.ownCopy]);
      if (error) return databaseError(error, "publish this image");
      return NextResponse.json({ error: "This photo was just changed somewhere else. Refresh the page and try again." }, { status: 409 });
    }
    if (result.ownCopy) await sweepCopies(supabase, id, photo, { publicPath: result.ownCopy, croppedPath: photo.cropped_path ?? null });
    await writeAudit(supabase, { action: "media.published", entityType: "talent", entityId: id, metadata: { photo_id: photo.id, reason: "profile picture" } });
  }

  const { error } = await supabase.rpc("set_featured_photo", { target_talent: id, photo: photo.id });
  if (error) return databaseError(error, "set the primary image");
  await writeAudit(supabase, { action: "media.primary_set", entityType: "talent", entityId: id, metadata: { photo_id: photo.id } });
  return NextResponse.json({ ok: true });
}
