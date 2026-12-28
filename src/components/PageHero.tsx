import type { ReactNode } from "react";
import type { HeroEdit } from "@/lib/hero-videos";
import { HeroVideo } from "./HeroVideo";

// The video opening of the roster and board pages: white words low on the film, under
// the dark site header. The shade keeps them readable over the brightest frame.
export function PageHero({ edit, eyebrow, title, back, children }: { edit: HeroEdit; eyebrow: string; title: string; back?: ReactNode; children?: ReactNode }) {
  return <section className="relative flex h-[78svh] max-h-[900px] min-h-[480px] items-end overflow-hidden bg-black text-white">
    <HeroVideo edit={edit} />
    <div aria-hidden className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/75 via-black/35 to-transparent" />
    <div aria-hidden className="absolute inset-x-0 bottom-0 h-[75%] bg-gradient-to-t from-black/90 via-black/60 to-transparent" />
    <div className="container relative z-10 pb-10 pt-28 sm:pb-14">
      {back}
      <div className="flex flex-col justify-between gap-6 pr-14 md:flex-row md:items-end md:gap-12">
        <div className="min-w-0">
          <p className="label-sm mb-4 text-white/80">{eyebrow}</p>
          <h1 className="display text-[clamp(52px,10vw,150px)] uppercase leading-[.84] tracking-[-.01em]">{title}</h1>
        </div>
        {children}
      </div>
    </div>
  </section>;
}
