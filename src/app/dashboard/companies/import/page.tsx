import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnauthorizedState } from "@/components/ui/States";
import { requirePage } from "@/lib/agency-auth";
import { AgencyImport } from "@/features/operations/components/AgencyImport";

export const metadata = { title: "Import agencies" };

export default async function ImportAgenciesPage() {
  const context = await requirePage("operations.manage");
  if (!context) return <UnauthorizedState />;
  return <div className="space-y-6">
    <Link href="/dashboard/companies" className="inline-flex items-center gap-2 text-xs text-[#6b6d66] hover:text-[#20211f]"><ArrowLeft size={14} aria-hidden />All agencies</Link>
    <PageHeader eyebrow="Agencies" title="Import agencies" description="Add a whole list at once from a CSV file. You choose where each column goes, and nothing is saved until you press Import." />
    <AgencyImport />
  </div>;
}
