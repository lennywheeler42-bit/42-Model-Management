import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseError, writeAudit } from "@/lib/api";
import { requireApi } from "@/lib/agency-auth";
import { firstIssue } from "@/lib/validation";
import { BATCH, FILLABLE, missingFrom, sameAgency, type AgencyRow } from "@/features/operations/agency-import";
import { companySchema } from "@/features/operations/schemas";

export const maxDuration = 60;

const schema = z.object({
  agencies: z.array(companySchema).min(1, "There are no agencies to import").max(BATCH),
  // Agencies already saved: leave them alone, or fill in only what they lack.
  existing: z.enum(["skip", "fill"]),
});

type Saved = { id: string } & AgencyRow;
const PAGE = 1000;

// Saves one batch of agencies read from a CSV file (the page sends them in batches).
// Nothing already saved is ever overwritten, so importing a file twice is harmless.
export async function POST(request: Request) {
  const auth = await requireApi("operations.manage");
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const { supabase } = auth.context;

  const saved: Saved[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("companies").select("id,name,kind,email,billing_email,phone,website,address_1,city,state,postal_code,country,notes").order("id").range(from, from + PAGE - 1);
    if (error) return databaseError(error, "read the saved agencies");
    saved.push(...(data as Saved[]));
    if (data.length < PAGE) break;
  }

  const create: AgencyRow[] = [];
  let filled = 0;
  let unchanged = 0;
  for (const item of parsed.data.agencies) {
    // Every row names the same columns, so one insert can hold them all.
    const row = { name: item.name, kind: item.kind, ...Object.fromEntries(FILLABLE.map((key) => [key, item[key] ?? null])) } as AgencyRow;
    if (create.some((other) => sameAgency(other, row))) { unchanged += 1; continue; }
    const match = saved.find((other) => sameAgency(other, row));
    if (!match) { create.push(row); continue; }
    const changes = parsed.data.existing === "fill" ? missingFrom(match, row) : {};
    if (!Object.keys(changes).length) { unchanged += 1; continue; }
    const { error } = await supabase.from("companies").update(changes).eq("id", match.id);
    if (error) return databaseError(error, `fill in ${row.name}`);
    Object.assign(match, changes);
    filled += 1;
  }
  if (create.length) {
    const { error } = await supabase.from("companies").insert(create);
    if (error) return databaseError(error, "save the agencies");
  }
  if (create.length || filled) await writeAudit(supabase, { action: "company.imported", entityType: "company", metadata: { created: create.length, filled } });
  return NextResponse.json({ created: create.length, filled, unchanged });
}
