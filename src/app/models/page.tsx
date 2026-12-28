import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TalentCard } from "@/components/TalentCard";
import { activeFilterCount, parseRosterFilters, rosterQuery } from "@/features/public/filters";
import { getPublicBoards } from "@/features/public/queries";
import { getFilterOptions, searchRoster } from "@/features/public/search";
import { RosterFilterBar } from "./RosterFilterBar";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Filtered and paged views are shareable but not indexed; the plain roster is canonical.
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const filters = parseRosterFilters(await searchParams);
  const filtered = activeFilterCount(filters) > 0 || (filters.page ?? 1) > 1;
  return {
    title: "Models",
    description: "Explore the 42 Model Management roster by board, height, skills and more.",
    alternates: { canonical: "/models" },
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

export default async function ModelsPage({ searchParams }: { searchParams: SearchParams }) {
  const filters = parseRosterFilters(await searchParams);
  const [result, boards, options] = await Promise.all([searchRoster(filters), getPublicBoards(), getFilterOptions()]);
  const filtered = activeFilterCount(filters) > 0;
  const pageHref = (page: number) => `/models${rosterQuery(filters, { page })}`;

  return (
    <main className="min-h-screen bg-[var(--paper)]">
      <SiteHeader dark />
      <PageHero edit="models" eyebrow="The roster" title="All talent">
        <div className="max-w-xs shrink-0"><p className="serif text-[18px] leading-snug text-white/85">Search our working roster by board, measurements or skills.</p><Link href="/#contact" className="label-sm mt-5 flex w-fit items-center gap-2 border-b border-white pb-1">Book talent <ArrowUpRight size={13} aria-hidden /></Link></div>
      </PageHero>
      <section className="container pb-16 sm:pb-24">
        <div id="search" className="scroll-mt-6 pt-10">
          <RosterFilterBar key={rosterQuery(filters, { page: undefined })} filters={filters} boards={boards} options={options} />
          <div className="mb-8 flex items-center justify-between text-[10px] font-800 uppercase tracking-[.15em] text-[var(--muted)]">
            <span aria-live="polite" className="label-sm">{result.total} {result.total === 1 ? "talent" : "talents"}{result.pageCount > 1 ? ` · page ${result.page} of ${result.pageCount}` : ""}</span>
            {filters.board && <Link href={`/models/${filters.board}`} className="hover:text-[var(--ink)]">Open board page ↗</Link>}
          </div>
          <h2 className="sr-only">Results</h2>
          {result.talents.length
            ? <div className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 md:gap-x-5 lg:grid-cols-4">{result.talents.map((talent, index) => <TalentCard key={talent.id} talent={talent} index={index} />)}</div>
            : <div className="flex min-h-72 flex-col items-center justify-center gap-4 border border-dashed border-[var(--line)] px-6 text-center text-sm text-[var(--muted)]">
                {filtered || result.page > 1 ? <>No talent matches these filters.<Link href="/models" className="text-[10px] font-800 uppercase tracking-[.14em] text-[var(--ink)] underline underline-offset-4">Clear filters</Link></> : "The roster is being updated. Please check back soon."}
              </div>}
          {result.pageCount > 1 && <nav aria-label="Roster pages" className="mt-16 flex items-center justify-between border-t border-[var(--line)] pt-6 text-[10px] font-800 uppercase tracking-[.14em]">
            {result.page > 1 ? <Link href={pageHref(result.page - 1)} rel="prev">← Previous</Link> : <span className="text-[var(--muted)] opacity-50">← Previous</span>}
            <span className="text-[var(--muted)]">{result.page} / {result.pageCount}</span>
            {result.page < result.pageCount ? <Link href={pageHref(result.page + 1)} rel="next">Next →</Link> : <span className="text-[var(--muted)] opacity-50">Next →</span>}
          </nav>}
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
