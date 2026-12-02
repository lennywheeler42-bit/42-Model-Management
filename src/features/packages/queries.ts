import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft } from "./drafts.ts";
import { DEFAULT_TEMPLATE, isEmail, type EmailTemplate } from "./email.ts";

// Reads for the package screens, always as the signed-in user (RLS applies).

export const PACKAGE_TEMPLATE_KEY = "package";

// The saved package email template, or the built-in one until staff save their own.
export async function packageTemplate(supabase: SupabaseClient): Promise<EmailTemplate> {
  const { data } = await supabase.from("email_templates").select("subject,body").eq("key", PACKAGE_TEMPLATE_KEY).maybeSingle();
  return data ? { subject: data.subject as string, body: data.body as string } : DEFAULT_TEMPLATE;
}

// What this person was still writing, by key. A form opens without its draft rather
// than not at all.
export async function loadDrafts(supabase: SupabaseClient, owner: string, keys: string[]): Promise<Draft[]> {
  const { data } = await supabase.from("message_drafts").select("key,data,updated_at").eq("user_id", owner).in("key", keys);
  return keys.map((key) => {
    const row = data?.find((item) => item.key === key);
    return { owner, key, data: row?.data ?? null, savedAt: (row?.updated_at as string | undefined) ?? null };
  });
}

export type PackageEmailRow = {
  id: string; to_email: string; to_name: string | null; subject: string; status: "queued" | "sent" | "manual" | "failed";
  expires_at: string; revoked_at: string | null; view_count: number; last_viewed_at: string | null; created_at: string;
};

// The token hash is never selected: the page has no use for it.
const EMAIL_COLUMNS = "id,to_email,to_name,subject,status,expires_at,revoked_at,view_count,last_viewed_at,created_at";

export async function packageEmails(supabase: SupabaseClient, packageId: string) {
  const { data, error } = await supabase.from("package_emails").select(EMAIL_COLUMNS).eq("package_id", packageId).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []) as PackageEmailRow[];
}

export type PackageOption = { id: string; title: string; talent: number };

// Packages that can be emailed, newest first.
export async function packageOptions(supabase: SupabaseClient) {
  const { data, error } = await supabase.from("packages").select("id,title,package_items(count)").order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as { id: string; title: string; package_items: { count: number }[] }[]).map((row) => ({ id: row.id, title: row.title, talent: row.package_items[0]?.count ?? 0 })) as PackageOption[];
}

// An agency a package can be sent to. `email` is null when there is no address for it.
export type Agency = { id: string; name: string; email: string | null };

// The address a package goes to: the agency's own, or that of someone there if the
// agency has none (the primary contact first).
export function agencyAddresses(companies: Agency[], contacts: { company_id: string; email: string | null; is_primary?: boolean }[]): Agency[] {
  return companies.map(({ id, name, email }) => {
    const people = contacts.filter((contact) => contact.company_id === id).sort((a, b) => Number(b.is_primary ?? false) - Number(a.is_primary ?? false));
    return { id, name, email: [email, ...people.map((contact) => contact.email)].map((value) => value?.trim() ?? "").find(isEmail) ?? null };
  });
}

// Active agencies by name. `include` keeps the agency the page was opened for, active or not.
export async function packageAgencies(supabase: SupabaseClient, include?: string | null) {
  const companies = supabase.from("companies").select("id,name,email").order("name").limit(1000);
  const [agencies, contacts] = await Promise.all([
    include ? companies.or(`is_active.eq.true,id.eq.${include}`) : companies.eq("is_active", true),
    supabase.from("company_contacts").select("company_id,email,is_primary").not("email", "is", null).order("name").limit(3000),
  ]);
  if (agencies.error) throw agencies.error;
  return agencyAddresses((agencies.data ?? []) as Agency[], (contacts.data ?? []) as { company_id: string; email: string | null; is_primary: boolean }[]);
}
