import { NextResponse } from "next/server";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { log } from "@/lib/log";
import { aiReviewConfigured, REVIEW_BATCH, reviewPhotos } from "@/features/media/review";

const schema = z.object({ photo_ids: z.array(z.string().uuid()).min(1).max(REVIEW_BATCH) });

export const maxDuration = 120;

// Reviews up to REVIEW_BATCH photos and returns suggestions; the dashboard calls it
// batch by batch. Saves nothing: the agent approves the result in the dashboard.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireApi("media.manage");
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });

  const { supabase } = auth.context;
  const { data, error } = await supabase.from("talent_photos").select("id,storage_bucket,storage_path,width,height")
    .eq("talent_id", id).in("id", parsed.data.photo_ids).is("archived_at", null);
  if (error) return databaseError(error, "load the photos");

  const ai = aiReviewConfigured();
  try {
    const reviews = await reviewPhotos(supabase, data ?? [], { ai });
    await writeAudit(supabase, { action: "media.reviewed", entityType: "talent", entityId: id, metadata: { photos: reviews.length, ai } });
    return NextResponse.json({ reviews, ai });
  } catch (failure) {
    log.error("media", "photo review failed", failure, { talent_id: id });
    const busy = failure instanceof Anthropic.RateLimitError || failure instanceof Anthropic.InternalServerError;
    return NextResponse.json({ error: busy ? "The photo review is busy. Try again in a minute." : "The photo review could not finish. Try again." }, { status: busy ? 503 : 500 });
  }
}
