import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { showForPicture } from "@/features/media/publish";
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
  const refused = await showForPicture(supabase, id, parsed.data.photo_id, "profile picture");
  if (refused) return refused;

  const { error } = await supabase.rpc("set_featured_photo", { target_talent: id, photo: parsed.data.photo_id });
  if (error) return databaseError(error, "set the primary image");
  await writeAudit(supabase, { action: "media.primary_set", entityType: "talent", entityId: id, metadata: { photo_id: parsed.data.photo_id } });
  return NextResponse.json({ ok: true });
}
