import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { showForPicture } from "@/features/media/publish";
import { refreshPublicSite } from "@/features/public/cache";

const schema = z.object({ board_id: z.string().uuid(), photo_id: z.string().uuid().nullable() });

// Making the website's copy of a large original can take a while.
export const maxDuration = 60;

// Sets the picture one board shows for this talent (migration 049); null goes back to
// the profile picture. Other boards and the profile picture are not touched.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireApi("media.manage");
  if ("response" in auth) return auth.response;
  refreshPublicSite();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });

  const { supabase } = auth.context;
  const { board_id, photo_id } = parsed.data;
  const { data: assignment, error: loadError } = await supabase.from("talent_board_assignments").select("board_id").eq("talent_id", id).eq("board_id", board_id).maybeSingle();
  if (loadError) return databaseError(loadError, "load the board");
  if (!assignment) return NextResponse.json({ error: "This talent is no longer on that board. Refresh the page." }, { status: 404 });

  if (photo_id) {
    const refused = await showForPicture(supabase, id, photo_id, "board picture");
    if (refused) return refused;
  }
  const { data: saved, error } = await supabase.rpc("set_board_photo", { target_talent: id, target_board: board_id, photo: photo_id });
  if (error) return databaseError(error, "set the board picture");
  if (!saved) return NextResponse.json({ error: "This talent is no longer on that board. Refresh the page." }, { status: 404 });
  await writeAudit(supabase, { action: "media.board_photo_set", entityType: "talent", entityId: id, metadata: { board_id, photo_id } });
  return NextResponse.json({ ok: true });
}
