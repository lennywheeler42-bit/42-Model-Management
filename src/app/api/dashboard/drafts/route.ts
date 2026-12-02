import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { DRAFT_KEY, draftPackage } from "@/features/packages/drafts";

const schema = z.object({
  key: z.string().regex(DRAFT_KEY),
  data: z.record(z.string(), z.unknown()).refine((value) => JSON.stringify(value).length <= 30_000, "This message is too long to keep").nullable(),
});

// Keeps what the signed-in person is typing in a package's message or email (null
// forgets it). Their own only: RLS allows nothing else. Not audited: nothing is sent
// or changed for anyone else.
export async function PUT(request: Request) {
  const auth = await requireApi("packages.manage");
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const { supabase, user } = auth.context;
  const { key, data } = parsed.data;
  const { error } = data
    ? await supabase.from("message_drafts").upsert({ user_id: user.id, key, package_id: draftPackage(key), data, updated_at: new Date().toISOString() }, { onConflict: "user_id,key" })
    : await supabase.from("message_drafts").delete().eq("user_id", user.id).eq("key", key);
  if (error) return databaseError(error, "keep the draft");
  return NextResponse.json({ ok: true });
}
