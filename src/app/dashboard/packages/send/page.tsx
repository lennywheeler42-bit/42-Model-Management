import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, UnauthorizedState } from "@/components/ui/States";
import { requirePage } from "@/lib/agency-auth";
import { log } from "@/lib/log";
import { mailerConfigured } from "@/lib/mailer";
import { getSiteSettings } from "@/features/cms/queries";
import { PackageEmailForm } from "@/features/packages/PackageEmailForm";
import { sendKey, type Draft } from "@/features/packages/drafts";
import { loadDrafts, packageAgencies, packageOptions, packageTemplate } from "@/features/packages/queries";

export const metadata = { title: "Email a package" };

const isId = (value: string | undefined): value is string => Boolean(value && /^[0-9a-f-]{36}$/i.test(value));

// Email a package to an agency or to any address: opened from an agency's page with
// ?agency=<id>.
export default async function SendPackagePage({ searchParams }: { searchParams: Promise<{ agency?: string }> }) {
  const context = await requirePage("packages.manage");
  if (!context) return <UnauthorizedState />;
  const { supabase } = context;
  const { agency: requested } = await searchParams;
  const agencyId = isId(requested) ? requested : null;

  let agencies: Awaited<ReturnType<typeof packageAgencies>>;
  let packages: Awaited<ReturnType<typeof packageOptions>>;
  let template: Awaited<ReturnType<typeof packageTemplate>>;
  let draft: Draft;
  try {
    [agencies, packages, template, [draft]] = await Promise.all([packageAgencies(supabase, agencyId), packageOptions(supabase), packageTemplate(supabase), loadDrafts(supabase, context.user.id, [sendKey(agencyId)])]);
  } catch (error) {
    log.error("packages", "send page failed", error);
    return <ErrorState title="This page could not be loaded" />;
  }
  const agency = agencies.find((item) => item.id === agencyId) ?? null;
  const settings = await getSiteSettings();
  const back = agency ? { href: `/dashboard/companies/${agency.id}`, label: agency.name } : { href: "/dashboard/packages", label: "All packages" };

  return <div className="space-y-6">
    <Link href={back.href} className="inline-flex items-center gap-2 text-xs text-[#6b6d66] hover:text-[#20211f]"><ArrowLeft size={14} aria-hidden />{back.label}</Link>
    <PageHeader eyebrow="Packages" title="Email a package" description={agency ? `Send ${agency.name} a package with a private link.` : "Send a package with a private link."} />
    <Card title="Email" description="Choose a package and where it goes: an agency or any email address. Each address gets a private link of its own.">
      <PackageEmailForm packages={packages} agencies={agencies} preselected={agency?.id} draft={draft} template={template} mailReady={mailerConfigured()} senderName={context.membership.full_name || "42 Model Management"} contactEmail={settings.contact_email} />
      <p className="mt-5 border-t border-[#efefeb] pt-4 text-xs text-[#6b6d66]">Need a new selection first? <Link href="/dashboard/packages" className="font-700 underline underline-offset-2">Create a package</Link>, add talent, then email it from the package page.</p>
    </Card>
  </div>;
}
