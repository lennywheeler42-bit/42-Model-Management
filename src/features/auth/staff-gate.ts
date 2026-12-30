import "server-only";
import { isStaffEmail } from "@/lib/staff-email";
import type { createServerSupabaseClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;

// Where a new session (Google or an email link) may go. An account that is not on
// the agency domain never enters the staff area: talent go to their portal, anyone
// else is signed out. The portal and password reset are open to every account.
export async function destinationAfterSignIn(supabase: Client, next: string) {
  if (/^\/portal(?:[/?#]|$)/.test(next) || /^\/login\/reset(?:[/?#]|$)/.test(next)) return next;
  const { data: { user } } = await supabase.auth.getUser();
  if (user && isStaffEmail(user.email)) return next;
  if (user) {
    const { data: member } = await supabase.from("agency_members").select("role,status").eq("user_id", user.id).maybeSingle();
    if (member?.role === "talent" && member.status === "active") return "/portal";
  }
  await supabase.auth.signOut({ scope: "local" });
  return "/login?error=staff_domain";
}
